import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { DsToastService } from '@agopify/ui';
import { AuthApiService } from '../../core/auth/auth-api.service';
import { BillingApiService, type BillingOverview, type PlanDefinition, type PlanCheckout, type PlanPaymentResult, type PlanPurchase } from '../../core/api/billing-api.service';
import { PlansPage } from './plans.page';

beforeEach(() => vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} })));
afterEach(() => { TestBed.resetTestingModule(); vi.unstubAllGlobals(); });

const plan: PlanDefinition = { id: 'GROW', name: 'Plan de prueba', priceLabel: 'S/ 100 al mes', priceCents: 10000, conversationQuota: 100, aiReplyQuota: 1000, aiTextQuota: 0, aiImageQuota: 0, productQuota: 100, couponQuota: 0, seatQuota: 2, platformBadge: true, integrations: [], description: 'Plan para pruebas', note: null, highlights: ['100 conversaciones'], prepay: [{ months: 1, discountPercent: 0, label: '1 mes', totalCents: 10000, monthlyCents: 10000 }, { months: 3, discountPercent: 10, label: '3 meses', totalCents: 27000, monthlyCents: 9000 }] };
const overview: BillingOverview = {
  currentPlan: plan, planStatus: 'ACTIVE', currentPeriodEnd: null, trialDays: 7,
  usage: { planTier: 'GROW', planStatus: 'ACTIVE', planExpiresAt: null, conversationsUsed: 20, conversationQuota: 100, extraChats: 0, aiRepliesUsed: 20, aiReplyQuota: 1000, aiTextsUsed: 0, aiTextQuota: 0, aiImagesUsed: 0, aiImageQuota: 0, productsUsed: 5, productQuota: 100, couponsActive: 0, couponQuota: 0, seatsUsed: 1, seatQuota: 2, conversationAtLimit: false, aiAtLimit: false, aiTextAtLimit: false, aiImageAtLimit: false, productAtLimit: false, couponAtLimit: false, seatAtLimit: false, integrations: [], periodStart: '2026-10-01T00:00:00Z' },
  plans: [plan], chatPacks: [{ chats: 100, priceCents: 1000, aiReplies: 1000 }], chatPacksAvailable: true, includedInAllPlans: ['Catálogo'], notes: ['Sin renovación automática'], checkoutEnabled: true, checkoutSimulated: false, checkoutHint: 'Paga tu suscripción.',
};
const checkout: PlanCheckout = { paymentId: 'test-payment', title: 'Plan de prueba', amountCents: 10000, currency: 'PEN', simulated: false, publicKey: null, payerEmail: 'payer@example.test', estimatedPeriodEnd: '2027-01-03T03:00:00Z' };
async function setup(data = overview, isManager = true, view?: string) {
  const api = {
    getPlans: vi.fn<() => Promise<BillingOverview>>().mockResolvedValue(data),
    createCheckout: vi.fn<(purchase: PlanPurchase) => Promise<PlanCheckout>>().mockResolvedValue(checkout),
    simulatePayment: vi.fn(async () => ({ status: 'active' as const })),
    paymentStatus: vi.fn<(id: string) => Promise<PlanPaymentResult>>(),
  };
  TestBed.configureTestingModule({ imports: [PlansPage], providers: [provideRouter([]), { provide: BillingApiService, useValue: api }, { provide: AuthApiService, useValue: { isManager: () => isManager } }] });
  const fixture = TestBed.createComponent(PlansPage); fixture.componentRef.setInput('view', view); fixture.detectChanges(); await fixture.whenStable();
  await vi.waitFor(() => expect(fixture.componentInstance.loading()).toBe(false)); fixture.detectChanges();
  return { page: fixture.componentInstance, fixture, api };
}

describe('Plan comparison and checkout recovery', () => {
  it('compares catalog limits and included integrations even when the subscription is expired', async () => {
    const lead: PlanDefinition = { ...plan, id: 'LEAD', name: 'Lidera', couponQuota: null, integrations: ['store'] };
    const custom: PlanDefinition = { ...lead, id: 'ENTERPRISE', name: 'A medida', priceCents: null, prepay: [] };
    const { fixture, api } = await setup({ ...overview, planStatus: 'EXPIRED', plans: [plan, lead, custom] }, false, 'change');
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.plan-grid')?.textContent).not.toContain(custom.name);
    expect(root.querySelector('[aria-labelledby="custom-plan-title"] a')?.getAttribute('href')).toBe('/help');
    const comparison = root.querySelector('[aria-labelledby="plan-comparison-title"]')!;
    expect(comparison.querySelector('table')).not.toBeNull();
    expect(Array.from(comparison.querySelectorAll('thead th'), cell =>
      cell.querySelector('span')?.textContent?.trim() ?? cell.textContent?.trim()))
      .toEqual(['Función o límite', plan.name, 'Lidera', 'A medida']);
    const cellsFor = (label: string) => {
      const row = Array.from(comparison.querySelectorAll('tbody tr')).find(item => item.querySelector('th')?.textContent?.trim() === label);
      return Array.from(row?.querySelectorAll('td') ?? [], cell => cell.textContent?.trim());
    };
    expect(cellsFor('3 meses')).toEqual([fixture.componentInstance.money(27000), fixture.componentInstance.money(27000), 'Según cotización']);
    expect(cellsFor('Cupones activos en la tienda')).toEqual(['No incluido', 'Sin límite fijo', 'Según cotización']);
    expect(cellsFor('Tienda web')).toEqual(['No incluido', 'Incluido', 'Incluido']);
    expect(api.createCheckout).not.toHaveBeenCalled();
  });

  it('keeps plan details accessible behind one contextual help action', async () => {
    const { fixture, page } = await setup();
    expect(fixture.nativeElement.textContent).not.toContain('Sin renovación automática');
    const help = fixture.nativeElement.querySelector('ds-button[label="Ver condiciones y ayuda de los planes"] button') as HTMLButtonElement;
    help.click(); fixture.detectChanges();
    expect(page.helpOpen()).toBe(true);
    const dialog = fixture.nativeElement.querySelector('dialog') as HTMLDialogElement;
    expect(dialog.textContent).toContain('Sin renovación automática');
    expect(dialog.textContent).toContain('Cobros');
    (dialog.querySelector('ds-button[label="Cerrar ayuda"] button') as HTMLButtonElement).click(); fixture.detectChanges();
    expect(page.helpOpen()).toBe(false);
    expect(fixture.nativeElement.querySelector('dialog')).toBeNull();
  });
  it('renders the API current plan without prepay and resolves its price from the catalog', async () => {
    const data = { ...overview, currentPlan: { ...plan } };
    Reflect.deleteProperty(data.currentPlan, 'prepay');
    const { page, fixture } = await setup(data);
    expect(fixture.nativeElement.textContent).toContain('Información del plan');
    expect(fixture.nativeElement.querySelector('.plan-grid')).toBeNull();
    expect(fixture.nativeElement.querySelector('a[href="/plans?view=change"]')?.textContent).toContain('Cambiar plan');
    expect(page.priceFor(data.currentPlan)?.totalCents).toBe(10000);
  });
  it('shows the total and monthly equivalent for the selected period', async () => {
    const { page, fixture } = await setup(overview, true, 'change');
    const period = fixture.nativeElement.querySelector('#plan-payment-period') as HTMLSelectElement;
    period.value = '3';
    period.dispatchEvent(new Event('change', { bubbles: true }));
    fixture.detectChanges();
    expect(page.priceFor(plan)?.totalCents).toBe(27000); expect(fixture.nativeElement.textContent).toContain('Total a pagar:'); expect(fixture.nativeElement.textContent).toContain('/mes equivalente');
    page.setMonths(99); expect(page.months()).toBe(3); expect(page.canSelect({ ...plan, prepay: [] }, overview)).toBe(false);
  });
  it('prevents duplicate purchase and locks period selection while opening checkout', async () => {
    const { page, api } = await setup(); let reject!: (error: Error) => void;
    api.createCheckout.mockImplementationOnce(() => new Promise((_resolve, fail) => { reject = fail; }));
    const opening = page.selectPlan(plan); page.setMonths(3); await page.selectPlan(plan); await page.buyChatPack(overview.chatPacks[0]);
    expect(api.createCheckout).toHaveBeenCalledTimes(1); expect(page.months()).toBe(1);
    reject(new Error('Offline')); await opening; expect(page.overview()).toEqual(overview); expect(page.errorMessage()).toBeTruthy(); expect(page.saving()).toBe(false);
  });
  it('retains an active checkout and prevents a second plan or pack purchase', async () => {
    const { page, api } = await setup(); await page.selectPlan(plan); page.setMonths(3); await page.buyChatPack(overview.chatPacks[0]); await page.selectPlan(plan); await page.load();
    expect(page.activeCheckout()?.checkout).toEqual(checkout); expect(api.createCheckout).toHaveBeenCalledTimes(1); expect(api.getPlans).toHaveBeenCalledTimes(1);
    page.closeCheckout(); expect(page.canSelect(plan, overview)).toBe(true);
  });
  it('keeps payment success separate from a failed overview refresh', async () => {
    const { page, api } = await setup(); await page.selectPlan(plan); api.getPlans.mockRejectedValueOnce(new Error('Offline')); await page.onCheckoutCompleted({ status: 'active', paymentId: checkout.paymentId });
    expect(page.successMessage()).toBeTruthy(); expect(page.overviewError()).toBeTruthy(); expect(page.overview()).toEqual(overview); expect(page.canSelect(plan, overview)).toBe(false);
    await page.load(); expect(page.overviewError()).toBeNull(); expect(page.successMessage()).toBeTruthy();
  });
  it('keeps simulated payment confirmation available after failure', async () => {
    const { page, fixture, api } = await setup(); api.createCheckout.mockResolvedValueOnce({ ...checkout, simulated: true }); await page.selectPlan(plan);
    expect(page.infoMessage()).toContain('Vencimiento previsto el 2 de enero de 2027');
    api.simulatePayment.mockRejectedValueOnce(new Error('Offline')); await page.confirmSimulation(); fixture.detectChanges();
    expect(page.pendingSimulation()).toBe(checkout.paymentId); expect(fixture.nativeElement.textContent).toContain('Confirmar pago de prueba'); expect(page.canSelect(plan, overview)).toBe(false);
    await page.confirmSimulation(); expect(page.pendingSimulation()).toBeNull();
  });
  it('preserves last usage on load failure and recovers without changing cents', async () => {
    const { page, api } = await setup(); api.getPlans.mockRejectedValueOnce(new Error('Offline')); await page.load();
    expect(page.overview()?.usage.conversationsUsed).toBe(20); expect(page.overviewError()).toBeTruthy(); await page.load(); expect(page.overviewError()).toBeNull(); expect(page.money(12345)).toContain('123.45');
  });
});

describe('subscription reactivation', () => {
  const expired: BillingOverview = { ...overview, planStatus: 'EXPIRED', planTrial: false };
  const alternative: PlanDefinition = { ...plan, name: 'Inicia', id: 'START' };

  it('places the last plan first and starts checkout for the selected period', async () => {
    const { fixture, page, api } = await setup({ ...expired, plans: [alternative, plan] }, true, 'change');
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('h1')?.textContent).toContain('Seleccionar plan');
    expect(element.querySelector('.plan-card h3')?.textContent).toContain(plan.name);
    expect(element.querySelector('.plan-card button')?.textContent).toContain('Renovar');
    expect(element.textContent).not.toContain('Chats extra');
    page.setMonths(3);
    await page.selectPlan(plan);
    expect(api.createCheckout).toHaveBeenCalledWith({ planTier: 'GROW', months: 3 });
  });

  it('labels an expired trial as activation while keeping the purchase disabled for agents', async () => {
    const { fixture, page, api } = await setup({ ...expired, planTrial: true }, false, 'change');
    const button = fixture.nativeElement.querySelector('.plan-card button') as HTMLButtonElement;
    expect(button.textContent).toContain('Activar');
    expect(button.disabled).toBe(true);
    await page.selectPlan(plan);
    expect(api.createCheckout).not.toHaveBeenCalled();
  });

  it('checks the latest attempt before allowing another purchase and confirms the new period', async () => {
    const { fixture, page, api } = await setup(expired);
    await page.selectPlan(plan);
    await page.onCheckoutCompleted({ status: 'pending', paymentId: 'latest-attempt' });
    await page.selectPlan(plan);
    expect(api.createCheckout).toHaveBeenCalledTimes(1);
    expect(page.canSelect(plan, expired)).toBe(false);
    api.paymentStatus.mockResolvedValue({ status: 'active' });
    api.getPlans.mockResolvedValue({ ...overview, currentPeriodEnd: '2026-12-31T12:00:00Z' });
    await page.checkPayment();
    fixture.detectChanges();
    expect(api.paymentStatus).toHaveBeenCalledWith('latest-attempt');
    expect(page.unsettledPaymentId()).toBeNull();
    await Promise.resolve();
    expect(TestBed.inject(DsToastService).politeAnnouncement()).toContain('Tu suscripción está activa');
    expect(fixture.nativeElement.textContent).toContain('Pagado hasta el');
  });
});

describe('plan purchasing permissions', () => {
  it('allows consultation but never starts a purchase for an agent role', async () => {
    const api = { getPlans: async () => null, createCheckout: vi.fn(), simulatePayment: vi.fn() };
    TestBed.configureTestingModule({ providers: [
      { provide: BillingApiService, useValue: api },
      { provide: AuthApiService, useValue: { isManager: () => false } },
    ] });
    const page = TestBed.runInInjectionContext(() => new PlansPage());
    await page.load();
    const data = { checkoutEnabled: true, chatPacksAvailable: true } as BillingOverview;
    const plan: PlanDefinition = {
      id: 'GROW', name: 'Plan QA', priceLabel: 'S/ 100', priceCents: 10000,
      conversationQuota: 100, aiReplyQuota: 100, aiTextQuota: 0, aiImageQuota: 0,
      productQuota: 100, couponQuota: 0, seatQuota: 1, platformBadge: true,
      integrations: [], description: '', note: null, highlights: [], prepay: [],
    };
    page.overview.set(data);
    expect(page.canSelect(plan, data)).toBe(false);
    await page.selectPlan(plan);
    await page.buyChatPack({ chats: 100, priceCents: 1000, aiReplies: 100 });
    page.pendingSimulation.set('qa-payment');
    await page.confirmSimulation();
    expect(api.createCheckout).not.toHaveBeenCalled();
    expect(api.simulatePayment).not.toHaveBeenCalled();
  });
});
