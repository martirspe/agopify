import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { OrdersApiService, type OrderDto, type OrderListScope } from '../../core/api/orders-api.service';
import { AuthApiService } from '../../core/auth/auth-api.service';
import { TenantsApiService } from '../../core/api/tenants-api.service';
import { OrdersPage } from './orders.page';
import { readOrderList } from './order-list';

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  TestBed.configureTestingModule({
    providers: [
      { provide: AuthApiService, useValue: { isManager: () => true } },
      { provide: TenantsApiService, useValue: { getMe: async () => ({ currency: 'PEN' }) } },
    ],
  });
});
afterEach(() => { TestBed.resetTestingModule(); vi.unstubAllGlobals(); });

describe('orders recovery', () => {
  it('does not invite creating an order when the list request failed, and retries', async () => {
    const api = {
      getPaymentProvider: async () => ({ mockMode: false }),
      listProducts: async () => [],
      list: vi.fn(async () => { throw new Error('unavailable'); return []; }),
    };
    TestBed.configureTestingModule({ imports: [OrdersPage], providers: [provideRouter([]), { provide: OrdersApiService, useValue: api }] });
    const fixture = TestBed.createComponent(OrdersPage);
    fixture.detectChanges(); await fixture.whenStable();
    await vi.waitFor(() => expect(fixture.componentInstance.loading()).toBe(false)); fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No pudimos cargar los pedidos');
    expect(fixture.nativeElement.textContent).not.toContain('No hay pedidos');
    expect((fixture.nativeElement.querySelector('header ds-button button') as HTMLButtonElement).disabled).toBe(true);
    api.list.mockResolvedValue([]);
    (fixture.nativeElement.querySelector('ds-empty-state button') as HTMLButtonElement).click();
    await fixture.whenStable();
    await vi.waitFor(() => expect(fixture.componentInstance.loading()).toBe(false)); fixture.detectChanges();
    expect(fixture.componentInstance.loadFailed()).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('Aún no hay pedidos');
    expect(fixture.nativeElement.textContent).not.toContain('Ver todos los pedidos');
  });
});

describe('order list UX', () => {
  const order = (status: OrderDto['status']): OrderDto => ({
    id: 'test-order', status, channel: 'WEB', delivery: null, serviceNote: null, trackingCode: null,
    currency: 'PEN', totalCents: 1000, customerName: 'Cliente de prueba', customerPhone: null,
    conversationId: null, createdAt: '2026-10-07T12:00:00Z', updatedAt: '2026-10-07T12:00:00Z',
    items: [], payments: [], conversation: null,
  });

  async function setup(initial: Record<string, string> = {}, data: OrderDto[] = [], scope?: OrderListScope, createDraft = false) {
    const params = new BehaviorSubject(convertToParamMap(initial));
    const api = { getPaymentProvider: async () => ({ mockMode: true }), listProducts: async () => [], list: vi.fn(async () => data),
      get: vi.fn(async (id: string): Promise<OrderDto> => ({ ...order('PAID'), id, trackingCode: 'TRACK-123' })), create: vi.fn(async () => order('DRAFT')) };
    TestBed.configureTestingModule({ imports: [OrdersPage], providers: [provideRouter([]),
      { provide: ActivatedRoute, useValue: { queryParamMap: params, snapshot: { queryParamMap: convertToParamMap(initial), data: { orderScope: scope, createDraft } } } },
      { provide: OrdersApiService, useValue: api },
    ] });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(OrdersPage);
    fixture.detectChanges(); await fixture.whenStable();
    await vi.waitFor(() => expect(fixture.componentInstance.loading()).toBe(false)); fixture.detectChanges();
    return { fixture, page: fixture.componentInstance, api, params, navigate };
  }

  it.each([undefined, 'drafts' as const])('opens the same draft editor from the %s list', async scope => {
    const { fixture, navigate } = await setup({}, [], scope);
    const empty = fixture.nativeElement.querySelector('ds-empty-state') as HTMLElement;
    Array.from(empty.querySelectorAll('button')).find(button => button.textContent?.includes('Crear pedido'))!.click();
    expect(navigate).toHaveBeenCalledWith(['/orders/drafts/new']);
  });

  it('searches abandoned checkouts without applying general order filters or offering creation', async () => {
    const { fixture, api } = await setup({ q: 'prueba', estado: 'PAID', vista: 'kanban' }, [
      { ...order('CANCELLED'), paymentState: 'expired' },
    ], 'abandoned');
    expect(api.list).toHaveBeenCalledWith({ scope: 'abandoned', q: 'prueba' });
    expect(fixture.nativeElement.querySelector('header ds-button')).toBeNull();
    expect(fixture.nativeElement.querySelector('table').textContent).toContain('Pago vencido');
  });

  it('reuses matching customer details and applies manual edits only when confirmed', async () => {
    const known = { ...order('PAID'), customerName: 'Cliente de prueba', customerPhone: '5550100' };
    const { page, api } = await setup({}, [known, { ...known, id: 'repeated-order' }], 'drafts', true);
    page.searchContacts('Cliente');
    await vi.waitFor(() => expect(page.contactResults()).toHaveLength(1));
    expect(api.list).toHaveBeenCalledWith({ tab: 'all', q: 'Cliente' });
    page.selectContact(page.contactResults()[0]);
    page.openContactForm();
    page.contactForm.controls.name.setValue('Nombre editado');
    expect(page.contactLabel()).toBe('Cliente de prueba');
    page.selectContact(page.contactForm.getRawValue());
    expect(page.contactLabel()).toBe('Nombre editado');
    expect(page.draftPending()).toBe(true);
  });

  it('combines selected catalog products and a custom item in the order currency', async () => {
    const { page, api } = await setup({}, [], 'drafts', true);
    page.products.set([
      { id: 'first', name: 'Cuaderno', basePriceCents: 900, currency: 'PEN', isAvailable: true },
      { id: 'second', name: 'Libro', basePriceCents: 1200, currency: 'PEN', isAvailable: true },
    ]);
    page.openProductPicker();
    page.pickProduct('first', true);
    page.pickProduct('second', true);
    page.addPickedProducts();
    await page.openCustomItem();
    page.customForm.patchValue({ title: 'Artículo adicional', price: '2,50', quantity: 2, weight: '0,25' });
    page.addCustomItem();
    expect(page.createSummary()).toEqual({ totalCents: 2600, currency: 'PEN' });
    await page.createOrder();
    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({
      currency: 'PEN',
      items: [
        { productId: 'first', title: 'Cuaderno', unitCents: 900, quantity: 1 },
        { productId: 'second', title: 'Libro', unitCents: 1200, quantity: 1 },
        { title: 'Artículo adicional', unitCents: 250, quantity: 2, customItem: { taxable: true, physical: true, weightGrams: 250 } },
      ],
    }));
  });

  it('keeps selected products when searching or filtering the picker', async () => {
    const { page } = await setup({}, [], 'drafts', true);
    page.products.set([
      { id: 'first', name: 'Cuaderno', sku: 'CUA', categories: ['Papelería'], basePriceCents: 900, currency: 'PEN', isAvailable: true },
      { id: 'second', name: 'Libro', sku: 'LIB', categories: ['Lectura'], basePriceCents: 1200, currency: 'PEN', isAvailable: true },
    ]);
    page.openProductPicker();
    page.pickProduct('first', true);
    page.productSearchBy.set('sku');
    page.productQuery.set('LIB');
    expect(page.pickerProducts().map(product => product.id)).toEqual(['second']);
    page.setPickerFilter('categories');
    page.pickerFilterValue.set('Papelería');
    expect(page.pickerProducts()).toEqual([]);
    page.onlyPicked.set(true);
    expect(page.pickerProducts().map(product => product.id)).toEqual(['first']);
  });

  it('omits the weight of a nonphysical custom line and keeps its tax choice', async () => {
    const { page } = await setup({}, [], 'drafts', true);
    await page.openCustomItem();
    page.customForm.patchValue({ title: 'Artículo sin envío', price: '10', taxable: false, weight: '1,5' });
    expect(page.customWeightGrams()).toBe(1500);
    page.customForm.controls.physical.setValue(false);
    page.addCustomItem();
    expect(page.createForm.controls.items.at(0).controls.customItem.value).toEqual({ taxable: false, physical: false });
  });

  it('shows added products as locked when reopening and preserves the edited unit price', async () => {
    const { page, fixture, api } = await setup({}, [], 'drafts', true);
    page.products.set([{ id: 'first', name: 'Cuaderno', basePriceCents: 900, currency: 'PEN', isAvailable: true }]);
    page.openProductPicker();
    page.pickProduct('first', true);
    page.addPickedProducts();
    page.openProductPicker();
    fixture.detectChanges();
    const checkbox = fixture.nativeElement.querySelector('dialog input[type="checkbox"]') as HTMLInputElement;
    expect(checkbox.checked).toBe(true);
    expect(checkbox.disabled).toBe(true);
    expect(page.pickerSelectionCount()).toBe(1);
    expect(page.canAddPicked()).toBe(false);
    page.pickProduct('first', true);
    page.addPickedProducts();
    expect(page.createForm.controls.items.length).toBe(1);

    page.openLinePrice(900);
    page.linePrice.setValue('7,25');
    page.applyLinePrice(0);
    expect(page.createSummary()?.totalCents).toBe(725);
    await page.createOrder();
    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({
      items: [{ productId: 'first', title: 'Cuaderno', unitCents: 725, quantity: 1 }],
    }));
  });

  it('offers the order history when there are completed orders but no pending ones', async () => {
    const { page, fixture, api, navigate } = await setup();
    api.list.mockResolvedValueOnce([]).mockResolvedValueOnce([order('COMPLETED')]);
    await page.load();
    fixture.detectChanges();

    const empty = fixture.nativeElement.querySelector('ds-empty-state') as HTMLElement;
    expect(empty.textContent).toContain('No hay pedidos pendientes');
    const history = Array.from(empty.querySelectorAll('button')).find(button => button.textContent?.includes('Ver todos los pedidos'));
    expect(history).toBeDefined();
    history?.click();
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: expect.objectContaining({ pestana: 'todos' }) }));
  });

  it('removes either URL filter while preserving the other and the view', async () => {
    const { fixture, navigate } = await setup({ pestana: 'todos', vista: 'kanban', estado: 'PAID', q: 'prueba' });
    (fixture.nativeElement.querySelector('[aria-label="Quitar filtro de búsqueda"]') as HTMLButtonElement).click();
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { q: null }, queryParamsHandling: 'merge' }));
    (fixture.nativeElement.querySelector('[aria-label="Quitar filtro de estado"]') as HTMLButtonElement).click();
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { estado: null, q: 'prueba' }, queryParamsHandling: 'merge' }));
  });

  it('shows payment status in mobile cards and the board without inferring it from order status', async () => {
    const paid = { ...order('PAID'), payments: [{ id: 'payment', status: 'SUCCEEDED' as const, provider: 'test', amountCents: 1000, currency: 'PEN', checkoutUrl: null, externalId: null, createdAt: '2026-10-07T12:00:00Z' }] };
    const { fixture, params } = await setup({ pestana: 'todos' }, [paid, { ...order('CANCELLED'), id: 'no-payment' }]);
    const mobile = fixture.nativeElement.querySelector('[aria-label="Lista de pedidos"]');
    expect(mobile.textContent).toContain('Pago: Pagado');
    expect(mobile.textContent).toContain('Pago: Sin registro');
    params.next(convertToParamMap({ pestana: 'todos', vista: 'kanban' }));
    await fixture.whenStable(); fixture.detectChanges();
    const board = fixture.nativeElement.querySelector('[aria-label="Pedidos por estado"]');
    expect(board.textContent).toContain('Pago: Pagado');
    expect(board.textContent).toContain('Pago: Sin registro');
    expect(board.getAttribute('tabindex')).toBe('0');
  });

  it('offers manual settlement and suppresses duplicate payment links during review', async () => {
    const { page } = await setup();
    const pending = { ...order('PENDING_PAYMENT'), paymentState: 'manual_review' };
    expect(page.canCollect(pending)).toBe(false);
    expect(page.nextActions(pending)).toContainEqual({ status: 'PAID', label: 'Confirmar abono' });
  });

  it('shows test mode only next to a collectable order', async () => {
    const { page, fixture } = await setup();
    const view = fixture.nativeElement as HTMLElement;
    expect(view.textContent).not.toContain('Cobro de prueba');
    page.selected.set(order('PENDING_PAYMENT'));
    fixture.detectChanges();
    expect(view.querySelector('dialog')?.textContent).toContain('Cobro de prueba');
    page.mockMode.set(false);
    fixture.detectChanges();
    expect(view.textContent).not.toContain('Cobro de prueba');
  });

  it('shows a single temporary confirmation inside the order dialog and keeps copy failures visible', async () => {
    const { page, fixture } = await setup();
    await page.openOrder('test-order');
    fixture.detectChanges();
    const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('Unavailable')) },
    });
    vi.useFakeTimers();
    try {
      await page.copyLink('https://example.test/payment');
      fixture.detectChanges();
      const host = fixture.nativeElement as HTMLElement;
      expect(host.querySelectorAll('ds-toast')).toHaveLength(1);
      expect(host.querySelector('dialog ds-toast [role="status"]')?.textContent).toContain('Enlace copiado');
      vi.advanceTimersByTime(5000);
      fixture.detectChanges();
      expect(host.querySelector('dialog ds-toast [role="status"]')?.textContent).not.toContain('Enlace copiado');

      await page.copyLink('https://example.test/payment');
      vi.advanceTimersByTime(5000);
      fixture.detectChanges();
      await Promise.resolve();
      fixture.detectChanges();
      expect(host.querySelector('dialog ds-toast [role="alert"]')?.textContent).toContain('Abre la página de pago');
    } finally {
      if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard);
      else Reflect.deleteProperty(navigator, 'clipboard');
      vi.useRealTimers();
    }
  });

  it('restores search, status and board from the URL and keeps cancelled orders visible', async () => {
    const { page, fixture, api } = await setup({ pestana: 'todos', vista: 'kanban', estado: 'CANCELLED', q: 'prueba' }, [order('CANCELLED')]);
    expect(api.list).toHaveBeenCalledWith({ scope: 'orders', tab: 'all', status: 'CANCELLED', q: 'prueba' });
    expect(page.kanbanBoard()).toMatchObject([{ id: 'CANCELLED', orders: [{ id: 'test-order' }] }]);
    expect(fixture.nativeElement.textContent).toContain('Cliente de prueba');
    expect(page.summary().total).toBe(1);
  });

  it('shows a search-empty recovery instead of prompting creation and clears the URL filters', async () => {
    const { page, fixture, params, api, navigate } = await setup({ pestana: 'todos', q: 'sin coincidencia', estado: 'PAID' });
    expect(fixture.nativeElement.textContent).toContain('No hay coincidencias');
    expect(fixture.nativeElement.querySelector('ds-empty-state').textContent).not.toContain('Crear pedido');
    page.clearFilters();
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { q: null, estado: null }, queryParamsHandling: 'merge' }));
    params.next(convertToParamMap({ pestana: 'todos' }));
    await fixture.whenStable(); fixture.detectChanges();
    expect(api.list).toHaveBeenLastCalledWith({ scope: 'orders', tab: 'all', q: undefined, status: undefined });
    expect(fixture.nativeElement.textContent).toContain('Aún no hay pedidos');
  });

  it('debounces search and changes view without losing the current query', async () => {
    const { page, navigate } = await setup();
    page.onSearch('pri'); page.onSearch('primero');
    expect(navigate).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith([], expect.objectContaining({ queryParams: { q: 'primero' }, replaceUrl: true })));
    page.onSearch('segundo'); page.setView('kanban');
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { vista: 'kanban', q: 'segundo' } }));
  });

  it('uses a readable list by default and ignores unsupported URL values', () => {
    expect(readOrderList(convertToParamMap({ vista: 'unsupported', estado: 'unknown' }))).toEqual({ tab: 'new', view: 'table', query: '', status: 'ALL' });
  });

  it('shows loading immediately, ignores older responses, and does not reopen a closed detail', async () => {
    const { page, fixture, api } = await setup();
    let resolveFirst!: (value: OrderDto) => void;
    api.get.mockImplementationOnce(() => new Promise(resolve => { resolveFirst = resolve; }));
    const first = page.openOrder('first'); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[aria-label="Cargando detalle del pedido"]')).not.toBeNull();
    await page.openOrder('second');
    resolveFirst({ ...order('PAID'), id: 'first' }); await first;
    expect(page.selected()?.id).toBe('second');
    let resolveClosed!: (value: OrderDto) => void;
    api.get.mockImplementationOnce(() => new Promise(resolve => { resolveClosed = resolve; }));
    const closed = page.openOrder('closed');
    page.closeDetail();
    resolveClosed({ ...order('PAID'), id: 'closed' }); await closed; fixture.detectChanges();
    expect(page.selected()).toBeNull();
    expect(page.detailLoading()).toBe(false);
    expect(fixture.nativeElement.querySelector('dialog')).toBeNull();
  });

  it('retries a failed order detail and hydrates the existing tracking code', async () => {
    const { page, fixture, api } = await setup();
    api.get.mockRejectedValueOnce(new Error('offline'));
    await page.openOrder('retry'); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('dialog').textContent).toContain('No pudimos abrir el pedido');
    (fixture.nativeElement.querySelector('dialog ds-empty-state button') as HTMLButtonElement).click();
    await fixture.whenStable(); fixture.detectChanges();
    expect(api.get).toHaveBeenLastCalledWith('retry');
    expect(page.selected()?.id).toBe('retry');
    expect(page.detailFailed()).toBe(false);
    expect(page.trackingDraft()).toBe('TRACK-123');
  });

  it('updates the product subtotal and prevents submitting fractional or missing quantities', async () => {
    const { page, fixture, api } = await setup({}, [], 'drafts', true);
    page.products.set([{ id: 'product', name: 'Producto de prueba', basePriceCents: 1250, currency: 'PEN', isAvailable: true }]);
    page.openProductPicker(); page.pickProduct('product', true); page.addPickedProducts(); fixture.detectChanges();
    expect(page.errorMessage()).toBeNull();
    page.createForm.controls.items.at(0).controls.quantity.setValue(3);
    expect(page.createSummary()).toMatchObject({ totalCents: 3750 });
    for (const quantity of [0, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1]) {
      page.createForm.controls.items.at(0).controls.quantity.setValue(quantity); fixture.detectChanges();
      (fixture.nativeElement.querySelector('ds-button[type="submit"] button') as HTMLButtonElement).click();
      await fixture.whenStable(); fixture.detectChanges();
      expect(page.createSummary()).toBeNull();
      expect(fixture.nativeElement.querySelector('#order-quantity-error-0').textContent).toContain('cantidad entera');
      expect(api.create).not.toHaveBeenCalled();
    }
    page.createForm.controls.items.at(0).controls.quantity.setValue(2); fixture.detectChanges();
    expect(page.createForm.valid).toBe(true);
    expect(page.errorMessage()).toBeNull();
    expect(fixture.nativeElement.querySelector('#order-quantity-error-0')).toBeNull();
    expect(page.createSummary()?.totalCents).toBe(2500);
  });

  it('submits a valid order from the editor button instead of cancelling the submit event', async () => {
    const { page, fixture, api, navigate } = await setup({}, [], 'drafts', true);
    page.products.set([{ id: 'product', name: 'Producto de prueba', basePriceCents: 1250, currency: 'PEN', isAvailable: true }]);
    page.openProductPicker(); page.pickProduct('product', true); page.addPickedProducts();
    page.createForm.controls.items.at(0).controls.quantity.setValue(2);
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('ds-button[type="submit"] button') as HTMLButtonElement).click();
    await fixture.whenStable(); fixture.detectChanges();
    expect(api.create).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ createPaymentLink: false, items: [{ productId: 'product', title: 'Producto de prueba', quantity: 2, unitCents: 1250 }] }));
    expect(navigate).toHaveBeenCalledWith(['/orders/drafts'], { queryParams: { orderId: 'test-order' }, replaceUrl: true });
  });

  it('does not offer a new charge for cancelled or already-paid orders', async () => {
    const { page, fixture } = await setup();
    for (const status of ['CANCELLED', 'PAID', 'COMPLETED'] as const) {
      page.selected.set(order(status)); fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('dialog').textContent).not.toContain('Generar enlace de pago');
      expect(page.canCollect(order(status))).toBe(false);
      await page.createLink(order(status));
      expect(page.saving()).toBe(false);
    }
    page.selected.set(order('PENDING_PAYMENT')); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('dialog').textContent).toContain('Generar enlace de pago');
  });
});
