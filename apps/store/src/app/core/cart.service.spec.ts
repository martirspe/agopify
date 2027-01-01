import { TestBed } from '@angular/core/testing';
import { CartService, type CartLine } from './cart.service';
import { ConversionSession } from './conversion-session.service';
import { StoreApiService } from './store-api.service';
import { StoreStateService } from './store-state.service';
import { AnalyticsService } from './analytics.service';
import { TemplateDemo } from './template-demo';

describe('Cart purchase persistence', () => {
  const line = (handle: string): Omit<CartLine, 'key' | 'quantity'> => ({
    handle, name: handle, variantId: null, variantLabel: null,
    unitCents: 1000, currency: 'PEN', imageUrl: null,
  });
  let cart: CartService;
  const anonymousCart = vi.fn(async () => ({ recorded: true }));
  beforeEach(() => {
    // Node 26 exposes an unavailable native storage global; use an isolated browser storage adapter.
    for (const name of ['localStorage', 'sessionStorage']) {
      const values = new Map<string, string>();
      vi.stubGlobal(name, {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => { values.set(key, value); },
        removeItem: (key: string) => { values.delete(key); },
      });
    }
    TestBed.configureTestingModule({ providers: [
      CartService,
      { provide: StoreApiService, useValue: { anonymousCart } },
      { provide: StoreStateService, useValue: { store: () => ({ slug: 'test-shop', isPreview: false }) } },
      { provide: AnalyticsService, useValue: { addToCart: vi.fn() } },
      { provide: TemplateDemo, useValue: { active: false, template: null } },
    ] });
    anonymousCart.mockClear();
    cart = TestBed.inject(CartService);
    cart.load('test-shop');
  });
  afterEach(() => { vi.unstubAllGlobals(); TestBed.resetTestingModule(); });

  it('passes an opaque marketing reference only with explicit checkout consent', () => {
    const original = window.location.href;
    const token = 'A'.repeat(32);
    try {
      window.history.replaceState(null, '', '?marketingRef=' + token);
      const session = TestBed.runInInjectionContext(() => new ConversionSession());
      session.captureMarketingReference();
      const next = 'B'.repeat(32);
      window.history.replaceState(null, '', '?marketingRef=' + next);
      session.captureMarketingReference();
      window.history.replaceState(null, '', '/checkout');
      expect(session.checkoutContacts(false)).toBeUndefined();
      window.history.replaceState(null, '', '?marketingRef=invalid');
      const restored = TestBed.runInInjectionContext(() => new ConversionSession());
      restored.captureMarketingReference();
      expect(restored.checkoutContacts(true)?.map(contact => contact.token)).toEqual([token, next]);
    } finally {
      window.history.replaceState(null, '', original);
    }
  });

  it('reports only opted-in cart changes and reserves the checkout revision', async () => {
    const conversion = TestBed.inject(ConversionSession);
    await cart.add(line('a'), 1);
    conversion.beginCartCheckout();
    expect(anonymousCart).not.toHaveBeenCalled();
    conversion.setCartConsent(true, true);
    conversion.beginCartCheckout();
    const checkout = conversion.checkoutCart()!;
    expect(checkout.revision).toBe(3);
    cart.clear();
    conversion.setCartConsent(false, false);
    await cart.add(line('b'), 1);
    expect(anonymousCart.mock.calls).toEqual([
      [{ sessionId: checkout.sessionId, revision: 1, action: 'ACTIVE', consent: true }],
      [{ sessionId: checkout.sessionId, revision: 2, action: 'CHECKOUT', consent: true }],
      [{ sessionId: checkout.sessionId, revision: 4, action: 'EMPTY', consent: true }],
      [{ sessionId: checkout.sessionId, revision: 5, action: 'FORGET', consent: false }],
    ]);
    expect(conversion.checkoutCart()).toBeUndefined();
  });

  it('CART-001 preserves product A when product B is added before checkout', async () => {
    await cart.add(line('a'), 2);
    await cart.add(line('b'), 1);
    cart.load('test-shop');
    expect(cart.lines().map(({ handle, quantity }) => ({ handle, quantity }))).toEqual([
      { handle: 'a', quantity: 2 }, { handle: 'b', quantity: 1 },
    ]);
  });

  it('CART-002 does not resolve an add until the cross-tab lock persists it', async () => {
    let unlock!: () => void;
    const gate = new Promise<void>(resolve => { unlock = resolve; });
    vi.stubGlobal('navigator', { locks: { request: async (_key: string, change: () => void) => {
      await gate; change();
    } } });
    let completed = false;
    const pending = cart.add(line('b'), 1).then(() => { completed = true; });
    await Promise.resolve();
    expect(completed).toBe(false);
    expect(cart.lines()).toEqual([]);
    unlock();
    await pending;
    cart.load('test-shop');
    expect(cart.lines()[0].handle).toBe('b');
  });

  it('applies concurrent quantity changes against the latest cart and respects the limit', async () => {
    await cart.add(line('a'), 1);
    const key = cart.lines()[0].key;
    await Promise.all([cart.changeQuantity(key, 1, 3), cart.changeQuantity(key, 1, 3)]);
    await cart.changeQuantity(key, 1, 3);
    expect(cart.count()).toBe(3);
    expect(cart.subtotalCents()).toBe(3000);
    await cart.remove(key);
    await cart.changeQuantity(key, 1);
    expect(cart.lines()).toEqual([]);
  });

  it('CART-003 combines repeated variants and respects the stock cap', async () => {
    await cart.add({ ...line('a'), variantId: 'small' }, 2, 3);
    await cart.add({ ...line('a'), variantId: 'small' }, 2, 3);
    await cart.add({ ...line('a'), variantId: 'large' }, 1, 3);
    expect(cart.lines().map(({ variantId, quantity }) => ({ variantId, quantity }))).toEqual([
      { variantId: 'small', quantity: 3 }, { variantId: 'large', quantity: 1 },
    ]);
  });
});
