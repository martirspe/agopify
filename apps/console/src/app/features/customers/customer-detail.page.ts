import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, firstValueFrom, forkJoin, from, map, of, startWith, Subject, switchMap, tap } from 'rxjs';
import { DsButtonComponent, DsConfirmService, DsDisclosureComponent, DsEmptyStateComponent, DsFormSectionComponent, DsIconComponent, DsLinkComponent, DsMenuComponent, DsPageFrameComponent, DsPageHeaderComponent } from '@agopify/ui';
import { CustomersApiService, type CustomerDetail, type CustomerOrderDecision, type CustomerOrderPair } from '../../core/api/customers-api.service';
import { AuthApiService } from '../../core/auth/auth-api.service';
import { MessagingApiService, type ConversationCustomerProfile } from '../../core/api/messaging-api.service';
import { OrdersApiService } from '../../core/api/orders-api.service';
import { customerChannelLabels, formatCustomerMoney } from './customer-display';

@Component({
  selector: 'app-customer-detail',
  imports: [DatePipe, RouterLink, DsButtonComponent, DsDisclosureComponent, DsEmptyStateComponent, DsFormSectionComponent, DsIconComponent, DsLinkComponent, DsMenuComponent, DsPageFrameComponent, DsPageHeaderComponent],
  templateUrl: './customer-detail.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomerDetailPage {
  private readonly api = inject(CustomersApiService);
  private readonly messaging = inject(MessagingApiService);
  private readonly orders = inject(OrdersApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly refresh = new Subject<void>();
  private readonly confirm = inject(DsConfirmService);
  protected readonly canReviewDuplicates = inject(AuthApiService).isManager();
  protected readonly reviewingDuplicate = signal(false);
  protected readonly duplicateFeedback = signal<{ error: boolean; text: string } | null>(null);
  protected readonly customer = signal<CustomerDetail | null>(null);
  protected readonly error = signal<'missing' | 'failed' | null>(null);
  protected readonly activity = signal<ReadonlyMap<string, ConversationCustomerProfile | null> | null>(null);
  protected readonly channels = customerChannelLabels;
  protected readonly formatMoney = formatCustomerMoney;
  protected readonly latestOrder = computed(() => this.customer()?.orders[0]);
  private readonly latestOrderId = computed(() => this.latestOrder()?.id);
  protected readonly orderPreview = toSignal(toObservable(this.latestOrderId).pipe(
    switchMap(id => id ? from(this.orders.get(id)).pipe(
      map(order => ({ id, state: 'ready' as const, items: order.items })),
      catchError(() => of({ id, state: 'failed' as const })),
      startWith({ id, state: 'loading' as const }),
    ) : of(null)),
  ));
  protected readonly timeline = computed(() => {
    const profile = this.customer();
    if (!profile) return [];
    const orders = profile.orders.map(order => ({
      id: order.id, date: order.createdAt, label: 'Pedido ' + order.code, detail: 'Pedido registrado',
      route: ['/orders', order.id], query: {},
    }));
    const conversations = profile.conversations.flatMap(thread => {
      const channel = this.channels[thread.channel] ?? thread.channel;
      const detail = this.activity()?.get(thread.id);
      return [
        { kind: 'inbound', date: thread.lastInboundAt, detail: 'Último mensaje del cliente' },
        { kind: 'operator', date: detail?.lastOperatorAt, detail: 'Última respuesta del equipo' },
      ].flatMap(event => event.date ? [{
        id: thread.id + '-' + event.kind, date: event.date, label: channel, detail: event.detail,
        route: ['/messages'], query: { conversation: thread.id },
      }] : []);
    });
    return [...orders, ...conversations].sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  });
  protected readonly orderStatus: Record<string, string> = {
    DRAFT: 'Borrador', PENDING_PAYMENT: 'Pendiente de pago', PAID: 'Pagado', FULFILLING: 'En preparación',
    SHIPPED: 'Enviado', COMPLETED: 'Completado', CANCELLED: 'Cancelado',
  };
  protected readonly reminderStatus: Record<string, string> = {
    SCHEDULED: 'Programado', PROCESSING: 'En proceso', SENT: 'Enviado', CANCELLED: 'Cancelado',
    SKIPPED: 'Omitido', FAILED: 'Fallido', EXPIRED: 'Vencido',
  };

  constructor() {
    this.route.paramMap.pipe(
      tap(() => this.duplicateFeedback.set(null)),
      switchMap(params => this.refresh.pipe(
        startWith(undefined),
        switchMap(() => {
          this.customer.set(null);
          this.error.set(null);
          this.activity.set(null);
          return this.api.get(params.get('customerKey') ?? '').pipe(
            catchError((error: unknown) => {
              this.error.set(error instanceof HttpErrorResponse && error.status === 404 ? 'missing' : 'failed');
              return of(null);
            }),
            switchMap(customer => {
              this.customer.set(customer);
              if (!customer?.conversations.length) return of(new Map<string, ConversationCustomerProfile | null>());
              return forkJoin(customer.conversations.map(thread => from(this.messaging.getCustomerProfile(thread.id)).pipe(
                catchError(() => of(null)),
                map(profile => [thread.id, profile] as const),
              ))).pipe(map(entries => new Map(entries)));
            }),
          );
        }),
      )),
      takeUntilDestroyed(),
    ).subscribe(activity => this.activity.set(activity));
  }

  protected retry() {
    this.refresh.next();
  }

  protected async reviewDuplicate(pair: CustomerOrderPair, decision: CustomerOrderDecision) {
    if (!this.canReviewDuplicates || this.reviewingDuplicate()) return;
    const routeKey = this.route.snapshot.paramMap.get('customerKey');
    this.reviewingDuplicate.set(true);
    this.duplicateFeedback.set(null);
    try {
      if (decision !== 'DISMISSED') {
        const link = decision === 'LINKED';
        const confirmed = await this.confirm.confirm({
          title: link ? 'Vincular pedidos' : 'Desvincular pedidos',
          message: link
            ? 'Confirma que los pedidos pertenecen a la misma persona. Sus compras se mostrarán en una sola ficha.'
            : 'Se retirará este vínculo. Si los pedidos tienen otros vínculos confirmados entre sí, seguirán en la misma ficha.',
          confirmLabel: link ? 'Vincular' : 'Desvincular',
        });
        if (!confirmed || routeKey !== this.route.snapshot.paramMap.get('customerKey')) return;
      }
      await firstValueFrom(this.api.reviewOrderLink(pair, decision));
      if (routeKey !== this.route.snapshot.paramMap.get('customerKey')) return;
      const text = { LINKED: 'Pedidos vinculados.', DISMISSED: 'Coincidencia descartada.', REVOKED: 'Vínculo retirado.' }[decision];
      this.duplicateFeedback.set({ error: false, text });
      this.retry();
    } catch {
      if (routeKey === this.route.snapshot.paramMap.get('customerKey')) {
        this.duplicateFeedback.set({ error: true, text: 'No se pudo guardar la decisión. Inténtalo de nuevo.' });
      }
    } finally {
      this.reviewingDuplicate.set(false);
    }
  }
}
