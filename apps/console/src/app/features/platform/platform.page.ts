import { combineLatest } from 'rxjs';
import { DatePipe, JsonPipe, formatDate } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  DsQuantityComponent, DsNotifyDirective,
  DsLinkComponent,
  DsIconComponent,
  DsBannerComponent,
  DsButtonComponent,
  DsConfirmService,
  DsDisclosureComponent,
  DsEmptyStateComponent,
  DsFormSectionComponent,
  DsPageHeaderComponent,
  DsSelectComponent,
} from '@agopify/ui';
import {
  PlatformApiService,
  PlatformAudit,
  PlatformDetail,
  PlatformMember,
  PlatformOverview,
  PlatformPage as Page,
  PlatformPayment,
  PlatformTenant,
  PlatformUser,
  platformError,
} from '../../core/api/platform-api.service';
import { PlatformOverviewComponent } from './platform-overview.component';

type Section = 'overview' | 'tenants' | 'payments' | 'operators' | 'audit';
type ActivationKind = 'transfer' | 'courtesy' | 'trial';
const TITLES: Record<Section, string> = {
  overview: 'Resumen operativo',
  tenants: 'Negocios',
  payments: 'Suscripciones y pagos',
  operators: 'Operadores',
  audit: 'Auditoría',
};
const PLAN_NAMES: Record<string, string> = {
  START: 'Inicia',
  GROW: 'Crece',
  SCALE: 'Escala',
  LEAD: 'Lidera',
  ENTERPRISE: 'A medida',
};

@Component({
  selector: 'app-platform-page',
  standalone: true,
  imports: [
    DsQuantityComponent, DsNotifyDirective,
    DsLinkComponent,
    DatePipe,
    JsonPipe,
    ReactiveFormsModule,
    RouterLink,
    DsIconComponent,
    DsBannerComponent,
    DsButtonComponent,
    DsDisclosureComponent,
    DsEmptyStateComponent,
    DsFormSectionComponent,
    DsPageHeaderComponent,
    DsSelectComponent,
    PlatformOverviewComponent,
  ],
  templateUrl: './platform.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlatformPage {
  readonly api = inject(PlatformApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly confirm = inject(DsConfirmService);
  private readonly fb = inject(FormBuilder);
  readonly section = signal<Section>('overview');
  readonly title = signal('');
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly loadFailed = signal(false);
  readonly success = signal('');
  readonly q = signal('');
  readonly state = signal('');
  readonly page = signal(1);
  readonly total = signal(0);
  readonly overview = signal<PlatformOverview | null>(null);
  readonly tenants = signal<PlatformTenant[]>([]);
  readonly payments = signal<PlatformPayment[]>([]);
  readonly audit = signal<PlatformAudit[]>([]);
  readonly operators = signal<PlatformUser[]>([]);
  readonly detail = signal<PlatformDetail | null>(null);
  readonly members = signal<PlatformMember[]>([]);
  readonly membersError = signal(false);
  readonly recovery = this.fb.nonNullable.group({ userId: ['', Validators.required], reason: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(300)]] });
  readonly names = PLAN_NAMES;
  private version = 0;
  readonly search = this.fb.nonNullable.group({ q: [''], state: [''] });
  readonly suspension = this.fb.nonNullable.group({
    reason: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(300)]],
  });
  readonly activation = this.fb.nonNullable.group({
    kind: this.fb.nonNullable.control<ActivationKind>('transfer', Validators.required),
    planTier: ['START', Validators.required],
    months: [1, Validators.required],
    amount: ['', [Validators.required, Validators.pattern(/^\d+(\.\d{1,2})?$/)]],
    reference: ['', [Validators.required, Validators.pattern(/^[A-Za-z0-9][A-Za-z0-9/_-]{5,99}$/)]],
    paidAt: [formatDate(new Date(), 'yyyy-MM-dd', 'en-US', '-0500'), Validators.required],
    reason: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(300)]],
  });
  readonly operator = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    fullName: [''],
    role: ['ADMIN', Validators.required],
    password: [''],
    reason: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(300)]],
  });

  constructor() {
    combineLatest([this.route.paramMap, this.route.queryParamMap])
      .pipe(takeUntilDestroyed())
      .subscribe(([, params]) => {
        this.q.set(params.get('q') ?? '');
        this.state.set(params.get('state') ?? '');
        this.page.set(Math.max(1, Number(params.get('page')) || 1));
        this.search.setValue({ q: this.q(), state: this.state() });
        void this.load();
      });
    this.activation.controls.kind.valueChanges.pipe(takeUntilDestroyed()).subscribe((kind) => {
      const { amount, reference, paidAt, planTier, months } = this.activation.controls;
      for (const control of [amount, reference, paidAt, planTier, months]) {
        if (kind === 'trial') control.disable({ emitEvent: false });
        else control.enable({ emitEvent: false });
      }
      amount.setValue(kind === 'courtesy' ? '0' : '');
    });
  }

  async sendRecovery() {
    if (this.busy() || this.loading() || !this.detail() || !this.api.can('accounts.recover')) return;
    if (this.recovery.invalid) { this.recovery.markAllAsTouched(); this.focusInvalid('platform-recovery'); return; }
    const { userId, reason } = this.recovery.getRawValue();
    const tenantId = this.detail()!.id;
    const member = this.members().find(member => member.user.id === userId);
    if (!member) return;
    if (!await this.confirm.confirm({ title: 'Enviar enlace de contraseña', message: `Se enviará un enlace de un solo uso a ${member.user.email}. La persona elegirá su contraseña. Sus sesiones se cerrarán cuando la guarde.`, confirmLabel: 'Enviar enlace' })) return;
    if (this.busy() || this.loading() || this.detail()?.id !== tenantId) return;
    this.busy.set(true); this.error.set(''); this.success.set('');
    try {
      const result = await this.api.request<{ message: string }>(`tenants/${encodeURIComponent(tenantId)}/members/${encodeURIComponent(userId)}/recovery`, { reason });
      this.recovery.reset(); this.success.set(result.message);
    } catch (error) { this.error.set(platformError(error)); }
    finally { this.busy.set(false); }
  }

  private focusInvalid(id: string) {
    queueMicrotask(() =>
      this.host.nativeElement
        .querySelector<HTMLElement>(
          `#${id} input.ng-invalid, #${id} textarea.ng-invalid, #${id} select.ng-invalid`,
        )
        ?.focus(),
    );
  }

  allowExitAfterLogout() {
    this.activation.markAsPristine();
    this.operator.markAsPristine();
    this.suspension.markAsPristine();
    this.recovery.markAsPristine();
  }

  async canLeave() {
    if (this.busy()) return false;
    if (!this.activation.dirty && !this.operator.dirty && !this.suspension.dirty && !this.recovery.dirty) return true;
    return this.confirm.confirm({
      title: 'Salir sin guardar',
      message: 'Los datos de esta operación todavía no se han registrado.',
      confirmLabel: 'Salir sin guardar',
    });
  }

  async load() {
    const version = ++this.version;
    this.loading.set(true);
    this.error.set('');
    this.loadFailed.set(false);
    const section = (this.route.snapshot.data['section'] ?? 'overview') as Section;
    this.section.set(section);
    this.title.set(TITLES[section]);
    const id = this.route.snapshot.paramMap.get('id');
    const params = new URLSearchParams({ page: String(this.page()) });
    if (this.q()) params.set('q', this.q());
    if (this.state() && section === 'tenants') params.set('state', this.state());
    try {
      if (id) {
        const [detail, payments] = await Promise.all([
          this.api.request<PlatformDetail>(`tenants/${encodeURIComponent(id)}`),
          this.api.request<Page<PlatformPayment>>(
            `tenants/${encodeURIComponent(id)}/payments?${params}`,
          ),
        ]);
        if (version !== this.version) return;
        this.detail.set(detail);
        this.members.set([]); this.membersError.set(false);
        if (this.api.can('accounts.recover')) {
          try {
            const members = await this.api.request<PlatformMember[]>(`tenants/${encodeURIComponent(id)}/members`);
            if (version !== this.version) return;
            this.members.set(members);
          } catch { if (version === this.version) this.membersError.set(true); }
        }
        if (version !== this.version) return;
        this.title.set(detail.name);
        this.payments.set(payments.items);
        this.total.set(payments.total);
        if (!this.activation.dirty) this.activation.controls.planTier.setValue(detail.planTier);
      } else {
        this.detail.set(null);
        if (section === 'overview') {
          const data = await this.api.request<PlatformOverview>('overview');
          if (version === this.version) this.overview.set(data);
        }
        if (section === 'tenants') {
          const data = await this.api.request<Page<PlatformTenant>>(`tenants?${params}`);
          if (version === this.version) {
            this.tenants.set(data.items);
            this.total.set(data.total);
          }
        }
        if (section === 'payments') {
          const data = await this.api.request<Page<PlatformPayment>>(`payments?${params}`);
          if (version === this.version) {
            this.payments.set(data.items);
            this.total.set(data.total);
          }
        }
        if (section === 'audit') {
          const data = await this.api.request<Page<PlatformAudit>>(`audit?${params}`);
          if (version === this.version) {
            this.audit.set(data.items);
            this.total.set(data.total);
          }
        }
        if (section === 'operators') {
          const data = await this.api.request<PlatformUser[]>('operators');
          if (version === this.version) this.operators.set(data);
        }
      }
    } catch (error) {
      if (version === this.version) {
        this.loadFailed.set(true);
        this.error.set(platformError(error));
      }
    } finally {
      if (version === this.version) this.loading.set(false);
    }
  }

  filter() {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        q: this.search.controls.q.value.trim() || null,
        state: this.search.controls.state.value || null,
        page: null,
      },
    });
  }
  paginate(delta: number) {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { page: this.page() + delta },
      queryParamsHandling: 'merge',
    });
  }
  tenantState(tenant: PlatformTenant) {
    return tenant.suspendedAt
      ? 'Suspendido'
      : tenant.planStatus === 'EXPIRED' ||
          (tenant.planExpiresAt && new Date(tenant.planExpiresAt) <= new Date())
        ? 'Vencido'
        : tenant.planTrial
          ? 'En prueba'
          : 'Activo';
  }
  money(amountCents: number, currency: string) {
    return new Intl.NumberFormat('es-PE', { style: 'currency', currency }).format(
      amountCents / 100,
    );
  }

  paymentState(status: string) {
    return (
      (
        {
          SUCCEEDED: 'Confirmado',
          PENDING: 'Pendiente',
          FAILED: 'Fallido',
          REFUNDED: 'Reembolsado',
          CANCELLED: 'Cancelado',
        } as Record<string, string>
      )[status] ?? status
    );
  }
  channelState(status: string) {
    return (
      (
        {
          PENDING: 'Pendiente',
          CONNECTED: 'Conectado',
          DISCONNECTED: 'Desconectado',
          ERROR: 'Requiere atención',
          DEGRADED: 'Requiere atención',
        } as Record<string, string>
      )[status] ?? status
    );
  }
  auditAction(action: string) {
    const recoveryActions: Record<string, string> = { 'account.recovery.requested': 'Enlace de contraseña solicitado', 'account.recovery.sent': 'Enlace de contraseña enviado', 'account.recovery.failed': 'Envío de enlace de contraseña fallido' };
    if (recoveryActions[action]) return recoveryActions[action];
    return (
      (
        {
          'platform.login': 'Inicio de sesión',
          'tenant.suspended': 'Negocio suspendido',
          'tenant.reactivated': 'Negocio reactivado',
          'billing.transfer_recorded': 'Transferencia registrada',
          'billing.courtesy_granted': 'Cortesía otorgada',
          'billing.trial_granted': 'Prueba habilitada',
          'operator.created': 'Operador creado',
          'operator.granted': 'Acceso de operador habilitado',
          'operator.role_changed': 'Rol de operador actualizado',
          'operator.password_reset': 'Contraseña de operador actualizada',
          'operator.revoked': 'Acceso de operador revocado',
          'operator.profile_updated': 'Perfil de operador actualizado',
        } as Record<string, string>
      )[action] ?? 'Operación administrativa'
    );
  }

  provider(provider: string) {
    return (
      (
        {
          bank_transfer: 'Transferencia',
          courtesy: 'Cortesía',
          mercadopago: 'Mercado Pago',
          mock: 'Prueba',
        } as Record<string, string>
      )[provider] ?? provider
    );
  }
  trialAvailable(tenant: PlatformDetail): boolean {
    return tenant.planTrial || (!!tenant.planExpiresAt && Date.parse(tenant.planExpiresAt) <= Date.now());
  }

  activationPlan(tenant: PlatformDetail) {
    return tenant.plans.find(({ id }) => id === this.activation.controls.planTier.value);
  }

  activationPeriod(tenant: PlatformDetail) {
    return this.activationPlan(tenant)?.periods.find(
      ({ months }) => months === this.activation.controls.months.value,
    );
  }

  monthsLabel(months: number) {
    return months === 1 ? '1 mes' : `${months} meses`;
  }
  invalid(form: 'activation' | 'operator' | 'suspension', field: string) {
    const control = (this[form] as FormGroup).get(field);
    return !!control?.touched && !!control.invalid;
  }

  async activate() {
    if (this.busy()) return;
    this.activation.markAllAsTouched();
    if (this.activation.invalid) {
      this.focusInvalid('platform-activation');
      return;
    }
    const tenant = this.detail();
    if (!tenant) return;
    const value = this.activation.getRawValue();
    const trial = value.kind === 'trial';
    const plan = this.activationPlan(tenant);
    const period = this.activationPeriod(tenant);
    const planName = trial ? tenant.trial.planName : plan?.name;
    const expiresAt = trial ? tenant.trial.expiresAt : period?.expiresAt;
    const duration = trial ? `${tenant.trial.days} días` : period && this.monthsLabel(period.months);
    if (!planName || !expiresAt || !duration || (trial && !this.trialAvailable(tenant))) {
      this.error.set('Revisa el plan y el periodo antes de continuar.');
      return;
    }
    const amountCents =
      Number(value.amount.split('.')[0]) * 100 +
      Number((value.amount.split('.')[1] ?? '').padEnd(2, '0'));
    if (value.kind === 'transfer' && amountCents <= 0) {
      this.error.set('Ingresa el importe recibido, mayor que cero.');
      return;
    }
    const operation = trial
      ? 'Prueba gratuita.'
      : value.kind === 'transfer'
        ? `Pago recibido de ${this.money(amountCents, 'PEN')}. Referencia ${value.reference}.`
        : 'Cortesía por S/ 0.';
    const replacesCurrent = !trial && plan?.replacesCurrent;
    this.busy.set(true);
    try {
      const confirmed = await this.confirm.confirm({
        title: trial ? 'Habilitar prueba' : value.kind === 'transfer' ? 'Registrar pago y activar plan' : 'Otorgar cortesía',
        message: `${tenant.name} · ${planName} · ${duration}. ${operation} Vencimiento previsto el ${formatDate(expiresAt, 'dd/MM/yyyy', 'en-US', '-0500')}.${replacesCurrent ? ' El nuevo plan sustituye la vigencia anterior y empieza al confirmar.' : ''}`,
        confirmLabel: trial ? 'Confirmar prueba' : 'Confirmar activación',
      });
      if (!confirmed) return;
      const reviewed = { reason: value.reason.trim(), expectedUpdatedAt: tenant.updatedAt };
      const result = await this.api.request<{ duplicate?: boolean; expiresAt?: string }>(
        `tenants/${tenant.id}/${trial ? 'trial' : 'activation'}`,
        trial ? reviewed : {
          ...reviewed,
          kind: value.kind,
          planTier: value.planTier,
          months: value.months,
          amountCents,
          currency: 'PEN',
          reference: value.reference,
          paidAt: `${value.paidAt}T00:00:00-05:00`,
        },
      );
      const end = result.expiresAt
        ? ` Vence el ${formatDate(result.expiresAt, 'dd/MM/yyyy HH:mm', 'en-US', '-0500')}.`
        : '';
      this.success.set(
        result.duplicate
          ? 'La operación ya estaba registrada. No se añadió otro periodo.'
          : `${trial ? 'Prueba habilitada por S/ 0.' : 'Plan habilitado. La operación quedó registrada.'}${end}`,
      );
      this.activation.reset({
        kind: 'transfer',
        planTier: value.planTier,
        months: 1,
        amount: '',
        reference: '',
        paidAt: formatDate(new Date(), 'yyyy-MM-dd', 'en-US', '-0500'),
        reason: '',
      });
      await this.load();
    } catch (error) {
      this.error.set(platformError(error));
    } finally {
      this.busy.set(false);
    }
  }

  async suspend() {
    if (this.busy()) return;
    this.suspension.markAllAsTouched();
    if (this.suspension.invalid) {
      this.focusInvalid('platform-suspension');
      return;
    }
    const tenant = this.detail();
    if (!tenant) return;
    this.busy.set(true);
    try {
      if (
        !(await this.confirm.confirm({
          title: tenant.suspendedAt ? 'Reactivar negocio' : 'Suspender negocio',
          message: tenant.suspendedAt
            ? 'Se restablecerá el servicio según la vigencia actual del plan.'
            : 'Se bloqueará el acceso al panel del negocio y se pausarán las capacidades del plan, incluida la tienda. La vigencia pagada seguirá transcurriendo.',
          confirmLabel: tenant.suspendedAt ? 'Reactivar' : 'Suspender',
          tone: tenant.suspendedAt ? 'default' : 'danger',
        }))
      )
        return;
      await this.api.request(`tenants/${tenant.id}/suspension`, {
        suspended: !tenant.suspendedAt,
        reason: this.suspension.controls.reason.value.trim(),
      });
      this.suspension.reset();
      this.success.set('Estado del negocio actualizado.');
      await this.load();
    } catch (error) {
      this.error.set(platformError(error));
    } finally {
      this.busy.set(false);
    }
  }

  editOperator(user: PlatformUser) {
    this.operator.reset({
      email: user.email,
      fullName: user.fullName ?? '',
      role: user.platformRole,
      password: '',
      reason: '',
    });
  }
  async saveOperator() {
    if (this.busy()) return;
    this.operator.markAllAsTouched();
    if (this.operator.invalid) {
      this.focusInvalid('platform-operator');
      return;
    }
    const value = this.operator.getRawValue();
    this.busy.set(true);
    try {
      if (
        !(await this.confirm.confirm({
          title:
            value.role === 'REVOKE' ? 'Revocar acceso de operador' : 'Guardar acceso de operador',
          message: `${value.email}: ${value.role === 'REVOKE' ? 'se retirará el acceso a la plataforma' : `rol ${value.role}`}. Los cambios de rol o contraseña cerrarán sus sesiones de plataforma.`,
          confirmLabel: 'Confirmar',
          tone: value.role === 'REVOKE' ? 'danger' : 'default',
        }))
      )
        return;
      await this.api.request('operators', {
        ...value,
        reason: value.reason.trim(),
        password: value.password || undefined,
      });
      this.operator.reset({ email: '', fullName: '', role: 'ADMIN', password: '', reason: '' });
      this.success.set('Acceso del operador actualizado.');
      await this.load();
    } catch (error) {
      this.error.set(platformError(error));
    } finally {
      this.busy.set(false);
    }
  }
}
