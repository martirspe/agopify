import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { By } from '@angular/platform-browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';
import { DsConfirmService } from '@agopify/ui';
import { ManualPaymentSettingsComponent } from './manual-payment-settings.component';
import { PaymentsPage } from './payments.page';
import { PaymentsApiService, type PaymentAccountView, type ConnectPaymentAccountPayload } from '../../core/api/payments-api.service';
import { AuthApiService } from '../../core/auth/auth-api.service';

const credential = 'TEST-' + 'x'.repeat(30);
const account: PaymentAccountView = { provider: 'mercadopago', connected: false, checkoutEnabled: false, publicKey: null, liveMode: false, externalUserId: null, verifiedAt: null, hasWebhookSecret: false, webhookUrl: 'https://example.test/webhook', simulatorAvailable: false, encryptionConfigured: true };

async function setup(view = account, manager = true, configureMercadoPago = true) {
  const api = { manualMethods: vi.fn().mockResolvedValue([]), saveManualMethods: vi.fn().mockImplementation(async (methods) => methods), get: vi.fn<() => Promise<PaymentAccountView>>().mockResolvedValue(view), connect: vi.fn<(payload: ConnectPaymentAccountPayload) => Promise<PaymentAccountView>>().mockResolvedValue({ ...view, connected: true, publicKey: credential }), disconnect: vi.fn<() => Promise<PaymentAccountView>>().mockResolvedValue(account) };
  const confirm = vi.fn<() => Promise<boolean>>().mockResolvedValue(true);
  const queryParamMap = convertToParamMap(configureMercadoPago ? { configurar: 'mercado-pago' } : {});
  TestBed.configureTestingModule({ imports: [PaymentsPage], providers: [provideRouter([]), { provide: ActivatedRoute, useValue: { queryParamMap: of(queryParamMap), snapshot: { queryParamMap } } }, { provide: PaymentsApiService, useValue: api }, { provide: AuthApiService, useValue: { isManager: () => manager } }, { provide: DsConfirmService, useValue: { confirm } }] });
  const fixture = TestBed.createComponent(PaymentsPage);
  fixture.detectChanges(); await fixture.whenStable();
  await vi.waitFor(() => expect(fixture.componentInstance.loading()).toBe(false)); fixture.detectChanges();
  return { page: fixture.componentInstance, fixture, api, confirm };
}
beforeEach(() => vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} })));
afterEach(() => { TestBed.resetTestingModule(); vi.unstubAllGlobals(); });

describe('Payment account connection', () => {
  it('discards credential drafts without connecting or disconnecting the saved account', async () => {
    const { page, fixture, api } = await setup({ ...account, connected: true, publicKey: credential });
    page.form.patchValue({ publicKey: '', accessToken: credential, liveMode: true });
    page.form.markAsDirty(); fixture.detectChanges();
    const docks = (fixture.nativeElement as HTMLElement).querySelectorAll('.ds-page-frame__overlay > ds-save-bar');
    expect(docks).toHaveLength(1);
    expect(docks[0].querySelector('button[form="payment-form"]')).not.toBeNull();
    const discard = Array.from(docks[0].querySelectorAll('button')).find(button => button.textContent?.trim() === 'Descartar');
    discard?.click(); fixture.detectChanges();
    expect(page.form.getRawValue()).toEqual({ publicKey: credential, accessToken: '', webhookSecret: '', liveMode: false });
    expect(page.form.pristine).toBe(true);
    expect(api.connect).not.toHaveBeenCalled();
    expect(api.disconnect).not.toHaveBeenCalled();
  });
  it('validates credentials next to their fields without calling the API', async () => {
    const { page, fixture, api } = await setup(); await page.save(); fixture.detectChanges();
    expect(api.connect).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('#payment-accessToken').getAttribute('aria-invalid')).toBe('true');
    expect(fixture.nativeElement.textContent).toContain('Introduce el Access Token');
  });
  it('locks controls, prevents duplicate saves and preserves the draft after failure', async () => {
    const { page, fixture, api } = await setup(); page.form.patchValue({ publicKey: credential, accessToken: credential });
    let reject!: (reason: Error) => void;
    api.connect.mockImplementationOnce(() => new Promise((_resolve, fail) => { reject = fail; }));
    const saving = page.save(); fixture.detectChanges(); await page.save();
    expect(api.connect).toHaveBeenCalledTimes(1);
    expect(fixture.nativeElement.querySelector('#payment-accessToken').matches(':disabled')).toBe(true);
    reject(new Error('Offline')); await saving;
    expect(page.form.controls.accessToken.value).toBe(credential); expect(page.operation()).toBeNull();
    await page.save(); expect(page.view()?.connected).toBe(true); expect(page.form.controls.accessToken.value).toBe('');
    expect(api.get).toHaveBeenCalledTimes(1);
  });
  it('preserves boolean environment selection and omits unchanged secrets', async () => {
    const { page, fixture, api } = await setup({ ...account, connected: true, publicKey: credential, hasWebhookSecret: true });
    const select: HTMLSelectElement = fixture.nativeElement.querySelector('#payment-environment');
    select.selectedIndex = 1; select.dispatchEvent(new Event('change')); fixture.detectChanges();
    await page.save(); expect(api.connect).toHaveBeenCalledWith({ publicKey: credential, liveMode: true });
  });
  it('lists Mercado Pago above the manual methods only while it is active', async () => {
    const { page, fixture, api } = await setup({ ...account, connected: true, publicKey: credential, hasWebhookSecret: true }, true, false);
    expect(fixture.nativeElement.textContent).not.toContain('Mercado Pago');
    const paymentOrder = () => Array.from((fixture.nativeElement as HTMLElement).querySelectorAll(
      '.ds-page-frame__body > app-manual-payment-settings, .ds-page-frame__body > ds-form-section',
    )).map((section) => section.localName);
    expect(paymentOrder()).toEqual(['app-manual-payment-settings']);
    const manualSettings = fixture.debugElement.query(By.directive(ManualPaymentSettingsComponent)).componentInstance;
    page.view.update((saved) => saved && { ...saved, checkoutEnabled: true });
    fixture.detectChanges();
    expect(paymentOrder()).toEqual(['ds-form-section', 'app-manual-payment-settings']);
    expect(fixture.nativeElement.querySelector('#payment-form')).not.toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('Desactivar Mercado Pago');
    expect(fixture.debugElement.query(By.directive(ManualPaymentSettingsComponent)).componentInstance).toBe(manualSettings);
    expect(api.connect).not.toHaveBeenCalled();
    page.view.update((saved) => saved && { ...saved, checkoutEnabled: false });
    fixture.detectChanges();
    expect(paymentOrder()).toEqual(['app-manual-payment-settings']);
    expect(fixture.nativeElement.querySelector('#payment-form')).toBeNull();
  });

  it('links from Mercado Pago configuration to Integraciones to change availability', async () => {
    const { fixture } = await setup();
    const link = fixture.nativeElement.querySelector('a[href="/integrations?category=Payments"]');
    expect(link?.textContent.trim()).toBe('Ir a Integraciones');
    expect(fixture.nativeElement.textContent).not.toContain('Activar Mercado Pago');
    expect(fixture.nativeElement.textContent).not.toContain('Desactivar Mercado Pago');
    expect(fixture.nativeElement.textContent).toContain('Conecta una cuenta y guarda la clave de notificaciones');
  });

  it('adds, removes and saves separate bank account details', async () => {
    const { fixture, api } = await setup(account, true, false);
    const settings: ManualPaymentSettingsComponent = fixture.debugElement.query(By.directive(ManualPaymentSettingsComponent)).componentInstance;
    const transfer = settings.methods().find(({ kind }) => kind === 'bank_transfer')!;
    transfer.enabled = true;
    settings.addAccount(transfer);
    settings.addAccount(transfer);
    settings.addAccount(transfer);
    settings.removeAccount(transfer, transfer.bankAccounts[1]);
    Object.assign(transfer.bankAccounts[0], { bank: 'Banco A', holder: 'Tienda', account: '000-001' });
    Object.assign(transfer.bankAccounts[1], { bank: 'Banco B', holder: 'Tienda', cci: '000 000-0000000000-02' });
    fixture.detectChanges();
    const dock = (fixture.nativeElement as HTMLElement).querySelector('.ds-page-frame__overlay > ds-save-bar')!;
    const save = dock.querySelector<HTMLButtonElement>('button[form="manual-payment-form"]')!;
    save.click();
    await fixture.whenStable();
    expect(api.saveManualMethods).not.toHaveBeenCalled();
    expect(settings.error()).toContain('Cuenta bancaria 2');
    transfer.bankAccounts[1].cci = '000 000-000000000000-02';
    save.click();
    await fixture.whenStable();
    expect(api.saveManualMethods).toHaveBeenCalledWith([{
      kind: 'bank_transfer',
      bankAccounts: [
        { bank: 'Banco A', holder: 'Tienda', account: '000001' },
        { bank: 'Banco B', holder: 'Tienda', cci: '00000000000000000002' },
      ],
    }]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('ds-save-bar')).toBeNull();

    const root = fixture.nativeElement as HTMLElement;
    const bank = root.querySelector<HTMLInputElement>('.bank-account__fields input')!;
    bank.value = 'Cambio sin guardar';
    bank.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('ds-save-bar button[type="button"]')!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(root.querySelector<HTMLInputElement>('.bank-account__fields input')!.value).toBe('Banco A');
    expect(root.querySelector('ds-save-bar')).toBeNull();
    expect(api.saveManualMethods).toHaveBeenCalledTimes(1);
  });

  it('describes a connected test account without promising real payments', async () => {
    const { fixture } = await setup({ ...account, connected: true, publicKey: credential, hasWebhookSecret: true });
    expect(fixture.nativeElement.textContent).toContain('sin dinero real');
    expect(fixture.nativeElement.textContent).not.toContain('ya puede cobrar con tarjeta');
  });
  it('blocks mutation without management permission or secure storage', async () => {
    const { page, api, confirm } = await setup({ ...account, connected: true }, false);
    page.form.patchValue({ publicKey: credential, accessToken: credential }); await page.save(); await page.disconnect();
    expect(api.connect).not.toHaveBeenCalled(); expect(confirm).not.toHaveBeenCalled();
    TestBed.resetTestingModule();
    const blocked = await setup({ ...account, encryptionConfigured: false });
    blocked.page.form.patchValue({ publicKey: credential, accessToken: credential }); await blocked.page.save();
    expect(blocked.api.connect).not.toHaveBeenCalled();
  });
  it('rechecks a pending confirmation and preserves the account when disconnection fails', async () => {
    const { page, api, confirm } = await setup({ ...account, connected: true, publicKey: credential });
    let approve!: (answer: boolean) => void;
    confirm.mockImplementationOnce(() => new Promise(resolve => { approve = resolve; }));
    const pending = page.disconnect(); page.saving.set(true); approve(true); await pending;
    expect(api.disconnect).not.toHaveBeenCalled(); page.saving.set(false);
    api.disconnect.mockRejectedValueOnce(new Error('Offline')); await page.disconnect();
    expect(page.view()?.connected).toBe(true); expect(page.errorMessage()).toBeTruthy();
    await page.disconnect(); expect(page.view()?.connected).toBe(false); expect(api.get).toHaveBeenCalledTimes(1);
  });
  it('recovers a failed status load without showing an empty account form', async () => {
    const { page, fixture, api } = await setup(); api.get.mockRejectedValueOnce(new Error('Offline')); await page.load(); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#payment-form')).toBeNull(); expect(page.loadFailed()).toBe(true);
    await page.load(); fixture.detectChanges(); expect(page.loadFailed()).toBe(false); expect(fixture.nativeElement.querySelector('form')).not.toBeNull();
  });
});
