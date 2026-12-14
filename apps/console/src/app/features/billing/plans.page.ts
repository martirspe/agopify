import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import {
  DsNotifyDirective, DsToastComponent,
  DsLinkComponent,
  DsBannerComponent,
  DsButtonComponent,
  DsDisclosureComponent,
  DsEmptyStateComponent,
  DsFormSectionComponent,
  DsIconComponent,
  DsMenuComponent,
  DsModalDirective,
  DsPageHeaderComponent,
  DsSelectComponent,
} from '@agopify/ui';
import {
  BillingApiService,
  BillingOverview,
  ChatPack,
  PlanCheckout,
  PlanPaymentResult,
  PlanPurchase,
  PrepayPrice,
} from '../../core/api/billing-api.service';
import { PlanCheckoutComponent } from './plan-checkout.component';
import { AuthApiService } from '../../core/auth/auth-api.service';
import { integrationInfo } from '../../core/integrations/integrations-state.service';

type PlanOption = BillingOverview['currentPlan'] & { prepay?: PrepayPrice[] };
type PlanQuota = keyof Pick<PlanOption,
  'conversationQuota' | 'aiReplyQuota' | 'productQuota' | 'seatQuota' |
  'couponQuota' | 'aiTextQuota' | 'aiImageQuota'
>;

const PLAN_QUOTAS: ReadonlyArray<{ key: PlanQuota; label: string }> = [
  { key: 'conversationQuota', label: 'Chats nuevos al mes' },
  { key: 'aiReplyQuota', label: 'Respuestas de Ago con IA al mes' },
  { key: 'productQuota', label: 'Productos en catálogo' },
  { key: 'seatQuota', label: 'Usuarios (incluye al propietario)' },
  { key: 'couponQuota', label: 'Cupones activos en la tienda' },
  { key: 'aiTextQuota', label: 'Textos y secciones con IA al mes' },
  { key: 'aiImageQuota', label: 'Imágenes con IA al mes' },
];

const PLAN_INTEGRATIONS = ([
  'instagram', 'store', 'custom_domain', 'tracking', 'team', 'tiktok_live',
] as const).map(integrationInfo);

@Component({
  selector: 'app-plans-page',
  standalone: true,
  imports: [
    DsNotifyDirective, DsToastComponent,
    DsLinkComponent,
    DsBannerComponent,
    DsButtonComponent,
    DsDisclosureComponent,
    DsEmptyStateComponent,
    DsFormSectionComponent,
    DsIconComponent,
    DsMenuComponent,
    DsModalDirective,
    DsPageHeaderComponent,
    DsSelectComponent,
    PlanCheckoutComponent,
    RouterLink,
  ],
  templateUrl: './plans.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlansPage {
  private readonly api = inject(BillingApiService);
  private readonly auth = inject(AuthApiService);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly paymentFeedback = viewChild<ElementRef<HTMLElement>>('paymentFeedback');
  readonly canManage = () => this.auth.isManager();

  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly overviewError = signal<string | null>(null);
  private loadInFlight = false;
  readonly successMessage = signal<string | null>(null);
  readonly infoMessage = signal<string | null>(null);
  readonly overview = signal<BillingOverview | null>(null);
  readonly view = input<string>();
  readonly choosingPlan = computed(() => this.view() === 'change');
  readonly expired = computed(() => this.overview()?.planStatus === 'EXPIRED');
  readonly trialExpired = computed(() => this.expired() && this.overview()?.planTrial === true);
  readonly planOptions = computed(() => {
    const data = this.overview();
    if (!data) return [];
    const plans = data.plans.filter(plan => plan.priceCents !== null);
    if (!this.expired()) return plans;
    const previous = plans.find(plan => plan.id === data.currentPlan.id);
    return previous ? [previous, ...plans.filter(plan => plan.id !== previous.id)] : plans;
  });
  readonly customPlan = computed(() => this.overview()?.plans.find(plan => plan.priceCents === null));
  readonly planQuotas = PLAN_QUOTAS;
  readonly planIntegrations = PLAN_INTEGRATIONS;
  private readonly quotaNumber = new Intl.NumberFormat('es-PE');
  readonly reactivated = signal(false);
  readonly unsettledPaymentId = signal<string | null>(null);
  /** Simulated checkout (development without platform credentials) waiting for confirmation. */
  readonly pendingSimulation = signal<string | null>(null);
  /** Plan or chat pack being paid in place with Mercado Pago. */
  readonly activeCheckout = signal<{ checkout: PlanCheckout; purchase: PlanPurchase } | null>(null);
  /** Months paid at once: 1, 3, 6 or 12. */
  readonly months = signal(1);
  readonly helpOpen = signal(false);

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    if (this.loadInFlight || this.activeCheckout()) return;
    this.loadInFlight = true;
    this.loading.set(true);
    this.overviewError.set(null);
    try {
      this.overview.set(await this.api.getPlans());
    } catch {
      this.overviewError.set('No pudimos actualizar tu plan y consumo. Reintenta para consultar su estado.');
    } finally {
      this.loading.set(false);
      this.loadInFlight = false;
    }
  }

  setMonths(months: number): void {
    const data = this.overview();
    if (!data || this.purchaseBlocked() || !this.periodOptions(data).some(option => option.months === months)) return;
    this.months.set(months);
  }

  changePeriod(event: Event): void {
    if (event.target instanceof HTMLSelectElement) this.setMonths(Number(event.target.value));
  }

  purchaseBlocked(): boolean {
    return this.loading() || this.saving() || !!this.overviewError() || !!this.activeCheckout() ||
      !!this.pendingSimulation() || !!this.unsettledPaymentId();
  }

  /** Price of the plan for the chosen period; quoted plans have none. */
  priceFor(plan: PlanOption): PrepayPrice | null {
    const prices = plan.prepay ?? this.overview()?.plans.find(item => item.id === plan.id)?.prepay ?? [];
    return prices.find((option) => option.months === this.months()) ?? null;
  }

  /** Largest discount offered, for the period selector hint. */
  maxDiscount(data: BillingOverview): number {
    return Math.max(0, ...data.plans.flatMap((plan) => plan.prepay.map((option) => option.discountPercent)));
  }

  periodOptions(data: BillingOverview): PrepayPrice[] {
    return data.plans.find((plan) => plan.prepay.length)?.prepay ?? [];
  }

  periodPriceLabel(plan: BillingOverview['plans'][number], months: number): string {
    if (plan.priceCents === null) return 'Según cotización';
    const price = plan.prepay.find(option => option.months === months);
    return price ? this.money(price.totalCents) : 'No disponible';
  }

  money(cents: number): string {
    return new Intl.NumberFormat('es-PE', {
      style: 'currency',
      currency: 'PEN',
      minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
    }).format(cents / 100);
  }

  quotaLabel(plan: PlanOption, key: PlanQuota): string {
    const quota = plan[key];
    if (quota === 0) return 'No incluido';
    if (quota === null) return plan.priceCents === null ? 'Según cotización' : 'Sin límite fijo';
    return this.quotaNumber.format(quota);
  }

  async selectPlan(plan: PlanOption): Promise<void> {
    const data = this.overview();
    if (!data || !this.canSelect(plan, data)) return;
    const months = this.months();
    await this.startCheckout(
      { planTier: plan.id, months },
      months === 1
        ? `Pago de prueba del plan ${plan.name} listo. Confírmalo para activar el plan.`
        : `Pago de prueba del plan ${plan.name} por ${months} meses listo. Confírmalo para activar el plan.`,
      'No pudimos abrir el pago de tu plan. Inténtalo de nuevo en unos minutos.',
    );
  }

  async buyChatPack(pack: ChatPack): Promise<void> {
    const data = this.overview();
    if (!data || !this.canManage() || this.purchaseBlocked() || !data.chatPacksAvailable || !data.checkoutEnabled) return;
    await this.startCheckout(
      { chatPackSize: pack.chats },
      `Pago de prueba de ${pack.chats} chats extra listo. Confírmalo para sumarlos a este mes.`,
      'No pudimos abrir el pago de tus chats extra. Inténtalo de nuevo en unos minutos.',
    );
  }

  private async startCheckout(purchase: PlanPurchase, simulatedMessage: string, fallback: string): Promise<void> {
    if (!this.canManage() || this.purchaseBlocked()) return;
    this.saving.set(true);
    this.reactivated.set(false);
    this.clearMessages();
    this.activeCheckout.set(null);
    try {
      const checkout = await this.api.createCheckout(purchase);
      if (checkout.simulated) {
        this.pendingSimulation.set(checkout.paymentId);
        const end = this.periodEndLabel(checkout.estimatedPeriodEnd);
        this.infoMessage.set(end ? `${simulatedMessage} Vencimiento previsto el ${end}.` : simulatedMessage);
        this.focusPaymentFeedback();
        return;
      }
      this.pendingSimulation.set(null);
      this.activeCheckout.set({ checkout, purchase });
    } catch (error) {
      this.errorMessage.set(this.messageFrom(error, fallback));
      this.focusPaymentFeedback();
    } finally {
      this.saving.set(false);
    }
  }

  async onCheckoutCompleted(result: PlanPaymentResult & { paymentId: string }): Promise<void> {
    if (!this.activeCheckout()) return;
    this.activeCheckout.set(null);
    this.clearMessages();
    this.showCheckoutResult(result, result.paymentId);
    await this.load();
    this.focusPaymentFeedback();
  }

  async checkPayment(): Promise<void> {
    const paymentId = this.unsettledPaymentId();
    if (!paymentId || this.saving() || !this.canManage()) return;
    this.saving.set(true);
    try {
      const result = await this.api.paymentStatus(paymentId);
      this.clearMessages();
      this.showCheckoutResult(result, paymentId);
      await this.load();
    } catch {
      this.errorMessage.set('No pudimos consultar el pago. Vuelve a consultar su estado en unos minutos.');
    } finally {
      this.saving.set(false);
      this.focusPaymentFeedback();
    }
  }

  private showCheckoutResult(result: PlanPaymentResult, paymentId: string): void {
    this.unsettledPaymentId.set(result.status === 'pending' || result.status === 'review' ? paymentId : null);
    this.showResult(result);
  }

  closeCheckout(): void {
    this.activeCheckout.set(null);
  }

  async confirmSimulation(): Promise<void> {
    const paymentId = this.pendingSimulation();
    if (!paymentId || !this.canManage() || this.saving() || this.loading() || this.overviewError()) return;
    this.saving.set(true);
    this.clearMessages();
    try {
      this.showResult(await this.api.simulatePayment(paymentId));
      this.pendingSimulation.set(null);
      await this.load();
    } catch (error) {
      this.errorMessage.set(this.messageFrom(error, 'No pudimos confirmar el pago de prueba.'));
    } finally {
      this.saving.set(false);
      this.focusPaymentFeedback();
    }
  }

  canSelect(plan: PlanOption, data: BillingOverview): boolean {
    if (!this.canManage() || this.purchaseBlocked()) return false;
    return plan.priceCents != null && data.checkoutEnabled && !!this.priceFor(plan);
  }

  buttonLabel(plan: PlanOption, data: BillingOverview): string {
    if (plan.id !== data.currentPlan.id) return `Elegir ${plan.name}`;
    if (data.planStatus === 'EXPIRED' && data.planTrial) return `Activar ${plan.name}`;
    if (data.planStatus === 'EXPIRED' && data.planTrial == null) return `Reactivar ${plan.name}`;
    return data.planStatus === 'TRIAL' ? `Pagar ${plan.name}` : `Renovar ${plan.name}`;
  }

  /** Plan name with its state, e.g. "Inicia (prueba gratis)". */
  currentPlanLabel(data: BillingOverview): string {
    if (data.planStatus === 'TRIAL') return `${data.currentPlan.name} (prueba gratis)`;
    if (data.planStatus === 'EXPIRED') return `${data.currentPlan.name} (vencido)`;
    return data.currentPlan.name;
  }

  statusBadge(data: BillingOverview): string {
    if (data.planStatus === 'TRIAL') return 'En prueba';
    if (data.planStatus === 'EXPIRED') return data.planTrial ? 'Prueba terminada' : 'Plan vencido';
    return 'Plan actual';
  }

  periodLabel(data: BillingOverview): string | null {
    const end = this.periodEndLabel(data.currentPeriodEnd);
    if (!end) return null;
    switch (data.planStatus) {
      case 'TRIAL':
        return `Tu prueba gratis termina el ${end}`;
      case 'EXPIRED':
        return `Venció el ${end}`;
      default:
        return `Pagado hasta el ${end}`;
    }
  }

  private periodEndLabel(value: string | null): string | null {
    if (!value) return null;
    return new Intl.DateTimeFormat('es-PE', { dateStyle: 'long', timeZone: 'America/Lima' }).format(new Date(value));
  }

  /** "12 de 300"; without a limit (or with an expired plan) only the amount used. */
  usageLabel(data: BillingOverview, used: number, quota: number | null): string {
    if (quota == null) return `${used} · sin límite`;
    if (data.planStatus === 'EXPIRED' && quota === 0) return `${used}`;
    return `${used} de ${quota}`;
  }

  private showResult(result: PlanPaymentResult): void {
    switch (result.status) {
      case 'active':
        if (this.expired()) this.reactivated.set(true);
        this.successMessage.set('¡Listo! Recibimos tu pago y ya está aplicado a tu cuenta.');
        break;
      case 'pending':
        this.infoMessage.set(
          'Tu pago está en proceso. Lo aplicaremos a tu cuenta cuando Mercado Pago lo confirme.',
        );
        break;
      case 'failed':
        this.errorMessage.set('El pago no se completó. Puedes intentarlo de nuevo.');
        break;
      case 'review':
        this.errorMessage.set(
          'Recibimos tu pago, pero necesitamos revisarlo antes de activar tu plan. Si no se activa en unas horas, escríbenos desde Ayuda.',
        );
        break;
    }
  }

  private clearMessages(): void {
    this.errorMessage.set(null);
    this.successMessage.set(null);
    this.infoMessage.set(null);
  }

  private focusPaymentFeedback(): void {
    if (this.destroyRef.destroyed) return;
    afterNextRender(() => this.paymentFeedback()?.nativeElement.focus(), { injector: this.injector });
  }

  private messageFrom(error: unknown, fallback: string): string {
    if (error instanceof HttpErrorResponse && [400, 403, 404, 503].includes(error.status)) {
      const message = error.error?.message;
      if (typeof message === 'string') return message;
      if (Array.isArray(message) && typeof message[0] === 'string') return message[0];
    }
    return fallback;
  }
}
