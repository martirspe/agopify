import { TestBed } from '@angular/core/testing';
import { convertToParamMap, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BehaviorSubject } from 'rxjs';
import { ActivatedRoute } from '@angular/router';
import { DsConfirmService } from '@agopify/ui';
import { CommerceIntegrationsApiService } from '../../core/api/commerce-integrations-api.service';
import { IntegrationsPage } from './integrations.page';
import { IntegrationsApiService, type IntegrationState } from '../../core/api/integrations-api.service';
import { MessagingApiService } from '../../core/api/messaging-api.service';
import { PaymentsApiService } from '../../core/api/payments-api.service';
import { LiveApiService, type TikTokStatus } from '../../core/api/live-api.service';
import { AuthApiService } from '../../core/auth/auth-api.service';

const state: IntegrationState = { key: 'store', active: false, enabled: false, included: true, available: true, requiredPlan: null, requires: null };
const tiktok: TikTokStatus = { enabled: false, oauthAvailable: false, connected: false, healthStatus: 'DISCONNECTED', accountId: null, capabilities: {}, lastCheckedAt: null, lastEventAt: null, errorCode: null, webhook: { configured: false, url: 'https://example.test/webhook', events: [] }, responseMode: 'HUMAN_ONLY', reservationSeconds: 600, maxReservationsPerSession: 10 };
async function setup(states = [state], manager = true) {
  const api = { list: vi.fn<() => Promise<IntegrationState[]>>().mockResolvedValue(states), enable: vi.fn<() => Promise<IntegrationState[]>>().mockResolvedValue([{ ...state, enabled: true, active: true }]), disable: vi.fn<() => Promise<IntegrationState[]>>().mockResolvedValue([state]) };
  const live = { status: vi.fn<() => Promise<TikTokStatus>>().mockResolvedValue(tiktok), connect: vi.fn(), disconnect: vi.fn() };
  const confirm = vi.fn<() => Promise<boolean>>().mockResolvedValue(true);
  const params = new BehaviorSubject(convertToParamMap({}));
  const commerce = { list: vi.fn().mockResolvedValue([]) };
  const payment = { connected: true, checkoutEnabled: false, hasWebhookSecret: true };
  const payments = {
    get: vi.fn().mockResolvedValue(payment),
    setCheckoutAvailability: vi.fn().mockImplementation(async (checkoutEnabled: boolean) => ({ ...payment, checkoutEnabled })),
  };
  TestBed.configureTestingModule({ imports: [IntegrationsPage], providers: [provideRouter([]), { provide: CommerceIntegrationsApiService, useValue: commerce }, { provide: ActivatedRoute, useValue: { queryParamMap: params, snapshot: { queryParamMap: params.value } } }, { provide: IntegrationsApiService, useValue: api }, { provide: MessagingApiService, useValue: { listChannels: async () => [], getWhatsAppSignupConfiguration: async () => ({ available: false, manualAvailable: true, canManage: manager, appId: null, graphVersion: 'v26.0', message: null }) } }, { provide: PaymentsApiService, useValue: payments }, { provide: LiveApiService, useValue: live }, { provide: AuthApiService, useValue: { isManager: () => manager } }, { provide: DsConfirmService, useValue: { confirm } }] });
  const fixture = TestBed.createComponent(IntegrationsPage); fixture.detectChanges(); await fixture.whenStable();
  await vi.waitFor(() => expect(fixture.componentInstance.loading()).toBe(false)); fixture.detectChanges();
  return { commerce, payments, page: fixture.componentInstance, fixture, api, live, confirm, params };
}
beforeEach(() => vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} })));
afterEach(() => { TestBed.resetTestingModule(); vi.unstubAllGlobals(); });

describe('Integrations state and actions', () => {
  it('reads saved commerce connections and distinguishes an unavailable list from an empty one', async () => {
    const { page, commerce, fixture } = await setup();
    const woo = () => page.cards().find(card => card.id === 'woocommerce')!;
    expect(woo().status).toBe('ready');
    commerce.list.mockResolvedValue([
      { platform: 'woocommerce', status: 'DISCONNECTED' },
      { platform: 'woocommerce', status: 'CONNECTED' },
      { platform: 'magento', status: 'ERROR' },
    ]);
    await page.load();
    fixture.detectChanges();
    const row = Array.from(fixture.nativeElement.querySelectorAll('li') as NodeListOf<HTMLElement>)
      .find(item => item.querySelector('h3')?.textContent === 'WooCommerce');
    expect(row?.textContent).toContain('Conectado');
    expect(row?.textContent).toContain('Ver conexión');
    expect(page.cards().find(card => card.id === 'magento')?.status).toBe('attention');
    commerce.list.mockRejectedValueOnce(new Error('offline'));
    await page.load();
    expect(woo().status).toBe('unknown');
    expect(page.errorMessage()).toBeNull();
    commerce.list.mockResolvedValue([{ platform: 'woocommerce', status: 'SYNCING' }]);
    await page.load();
    expect(woo().status).toBe('syncing');
  });
  it('offers both WhatsApp modes and shows manual availability while Meta authorization is unavailable', async () => {
    const { page, fixture } = await setup();
    expect(page.cards().find(card => card.id === 'whatsapp')?.actions).toEqual([
      { label: 'Conectar con Meta', link: '/channels?connection=meta', disabled: true },
      { label: 'Credenciales propias', link: '/channels?connection=manual', disabled: false },
    ]);
    expect(fixture.nativeElement.textContent).toContain('Credenciales propias');
  });
  it('hides unavailable data on load failure and recovers on retry', async () => {
    const { page, fixture, api } = await setup(); api.list.mockRejectedValueOnce(new Error('Offline')); await page.load(); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#features-title')).toBeNull(); expect(page.errorMessage()).toBeTruthy();
    await page.load(); fixture.detectChanges(); expect(fixture.nativeElement.querySelector('#features-title')).not.toBeNull();
  });
  it('prevents duplicate mutations and keeps the last state after a failed change', async () => {
    const { page, api } = await setup(); const card = page.features().find(item => item.key === 'store')!;
    let reject!: (reason: Error) => void;
    api.enable.mockImplementationOnce(() => new Promise((_resolve, fail) => { reject = fail; }));
    const saving = page.toggle(card); await page.toggle(card); await page.load();
    expect(api.enable).toHaveBeenCalledTimes(1); expect(api.list).toHaveBeenCalledTimes(1);
    reject(new Error('Offline')); await saving; expect(page.activeCount()).toBe(0); expect(page.busyKey()).toBeNull();
    await page.toggle(card); expect(page.activeCount()).toBe(1); expect(page.actionSuccess()).toBeTruthy();
  });
  it('retains successful activation when the subsequent TikTok status request fails', async () => {
    const { page, api, live } = await setup([{ ...state, key: 'tiktok_live' }]);
    api.enable.mockResolvedValueOnce([{ ...state, key: 'tiktok_live', enabled: true, active: true }]);
    live.status.mockRejectedValueOnce(new Error('Offline')); await page.toggle(page.features().find(item => item.key === 'tiktok_live')!);
    expect(page.integrations.isActive('tiktok_live')).toBe(true); expect(page.actionSuccess()).toBeTruthy(); expect(page.actionError()).toBeNull(); expect(page.connectionError()).toBeTruthy();
  });
  it('points the merchant to store analytics after activating tracking', async () => {
    const tracking: IntegrationState = { ...state, key: 'tracking' };
    const { page, api } = await setup([tracking]);
    api.enable.mockResolvedValueOnce([{ ...tracking, enabled: true, active: true }]);

    await page.toggle(page.features().find(item => item.key === 'tracking')!);

    expect(page.actionSuccess()).toContain('«Analítica de la tienda»');
  });
  it('guards non-managers and unavailable functions', async () => {
    const { page, api, live } = await setup([state], false); await page.toggle(page.features().find(item => item.key === 'store')!); await page.connectTikTok();
    expect(api.enable).not.toHaveBeenCalled(); expect(live.connect).not.toHaveBeenCalled();
    TestBed.resetTestingModule(); const allowed = await setup(); await allowed.page.toggle(allowed.page.features().find(item => item.key === 'team')!);
    expect(allowed.api.enable).not.toHaveBeenCalled();
  });
  it('rechecks busy state after a pending destructive confirmation', async () => {
    const { page, api, confirm } = await setup([{ ...state, active: true, enabled: true }]);
    let approve!: (value: boolean) => void; confirm.mockImplementationOnce(() => new Promise(resolve => { approve = resolve; }));
    const pending = page.toggle(page.features().find(item => item.key === 'store')!); page.busyKey.set('team'); approve(true); await pending;
    expect(api.disable).not.toHaveBeenCalled();
  });
  it('shows the activation control with configuration guidance when disconnected', async () => {
    const { page, fixture, payments } = await setup();
    payments.get.mockResolvedValueOnce({ connected: false, checkoutEnabled: false, hasWebhookSecret: false });
    await page.load();
    fixture.detectChanges();
    const button = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button'))
      .find((action) => action.textContent?.trim() === 'Activar Mercado Pago');
    expect(button?.disabled).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('Conecta tu cuenta para aceptar pagos automáticos.');
  });

  it('activates and deactivates Mercado Pago from Integraciones', async () => {
    const { page, fixture, payments } = await setup();
    const action = (label: string) => Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button'))
      .find((button) => button.textContent?.trim() === label);
    expect(page.cards().find(({ id }) => id === 'mercadopago')?.link).toBe('/payments?configurar=mercado-pago');
    action('Activar Mercado Pago')?.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(page.paymentAccount()?.checkoutEnabled).toBe(true);
    expect(page.cards().find(({ id }) => id === 'mercadopago')?.link).toBe('/payments');
    action('Desactivar Mercado Pago')?.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(payments.setCheckoutAvailability.mock.calls).toEqual([[true], [false]]);
    expect(page.paymentAccount()?.checkoutEnabled).toBe(false);
  });

  it('restores category from URL changes and rejects unknown values', async () => {
    const { page, params } = await setup(); params.next(convertToParamMap({ category: 'Payments' }));
    expect(page.filter()).toBe('Payments'); expect(page.cards().map(card => card.id)).toEqual(['mercadopago']);
    params.next(convertToParamMap({ category: 'unknown' })); expect(page.filter()).toBe('ALL');
  });
});
