import {
  DsQuantityComponent, DsNotifyDirective, DsToastComponent,
  DsBannerComponent,
  DsButtonComponent,
  DsCheckboxComponent,
  DsCatalogIndexToolbarComponent,
  DsCatalogIndexComponent,
  DsCatalogFilterSearchComponent,
  DsDisclosureComponent,
  DsEmptyStateComponent,
  DsFormSectionComponent,
  DsIconComponent,
  type DsIconName,
  DsLinkComponent,
  DsMenuComponent,
  DsModalDirective,
  DsPageHeaderComponent,
  DsSelectComponent,
} from '@agopify/ui';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  TemplateRef,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthApiService } from '../../core/auth/auth-api.service';
import type { CustomerIdentityLink } from '../../core/api/messaging-api.service';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { auditTime, tap } from 'rxjs';
import { InboxStreamService } from '../../core/api/inbox-stream.service';
import { ChatComposerInputDirective } from '../../shared/chat-composer-input.directive';
import { ChatVoiceButton } from '../get-started/chat-voice-button';
import { ConsoleAssistantLayoutService } from '../../layout/console-assistant-layout.service';
import { ConsoleRailTooltipDirective } from '../../layout/console-rail-tooltip.directive';
import { ConsoleAssistantApiService, type InboxAssistantRequest } from '../../core/api/console-assistant-api.service';
import {
  ConversationDetail,
  ConversationListItem,
  MessagingApiService,
  type ConversationScoring,
  type ConversationCustomerProfile,
  MessageTemplate,
} from '../../core/api/messaging-api.service';

import {
  OrdersApiService,
  ProductOption,
} from '../../core/api/orders-api.service';

/** Distance from the bottom (px) under which a refreshed thread keeps following new messages. */
const FOLLOW_THRESHOLD_PX = 120;
/** Bursts of events (agent text + photos) collapse into one refetch. */
const REFRESH_WINDOW_MS = 300;
const MESSAGE_DATE = new Intl.DateTimeFormat('es-PE', { dateStyle: 'long' });
const MESSAGE_GROUP_INTERVAL_MS = 5 * 60 * 1000;

@Component({
  selector: 'app-messages-page',
  standalone: true,
  imports: [
    DsQuantityComponent, DsNotifyDirective, DsToastComponent,
    ReactiveFormsModule,
    DatePipe,
    RouterLink,
    ChatComposerInputDirective,
    ChatVoiceButton,
    ConsoleRailTooltipDirective,
    DsBannerComponent,
    DsButtonComponent,
    DsCheckboxComponent,
    DsDisclosureComponent,
    DsEmptyStateComponent,
    DsFormSectionComponent,
    DsIconComponent,
    DsLinkComponent,
    DsMenuComponent,
    DsModalDirective,
    DsPageHeaderComponent,
    DsSelectComponent,
    DsCatalogIndexToolbarComponent,
    DsCatalogIndexComponent,
    DsCatalogFilterSearchComponent,
  ],
  templateUrl: './messages.page.html',
  styleUrl: './messages.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MessagesPage {
  private readonly api = inject(MessagingApiService);
  protected readonly canCorrectScore = inject(AuthApiService).isManager();
  protected readonly identityStatus = signal<{ links: CustomerIdentityLink[]; peers: ConversationListItem[] } | null>(null);
  protected readonly identityCommand = signal('');
  protected readonly identityError = signal('');
  protected readonly identityBusy = signal(false);

  protected async loadIdentity(id: string, channel: string) {
    await this.runIdentityAction(id, async () => {
      const [links, peers] = await Promise.all([
        this.api.identityLinks(id),
        this.canCorrectScore
          ? this.api.listConversations({ channelType: channel === 'WHATSAPP' ? 'INSTAGRAM' : 'WHATSAPP' })
          : Promise.resolve([]),
      ]);
      if (this.openedConversationId() === id) this.identityStatus.set({ links, peers });
    });
  }

  protected async beginIdentity(id: string, peerId: string, sharePreferences: boolean) {
    if (!peerId) return;
    await this.runIdentityAction(id, async () => {
      const { command, ...link } = await this.api.beginIdentityLink(id, peerId, sharePreferences);
      if (this.openedConversationId() !== id) return;
      this.identityCommand.set(command);
      this.identityStatus.update(status => status && { ...status, links: [link, ...status.links] });
    });
  }

  protected async revokeIdentity(id: string, linkId: string) {
    await this.runIdentityAction(id, async () => {
      await this.api.revokeIdentityLink(id, linkId);
      if (this.customerProfile()?.id === id) await this.loadCustomerProfile(id);
      const links = await this.api.identityLinks(id);
      if (this.openedConversationId() !== id) return;
      this.identityCommand.set('');
      this.identityStatus.update(status => status && { ...status, links });
    });
  }

  protected identityLinkStatus(link: CustomerIdentityLink): string {
    if (link.revokedAt) return 'Revocado';
    if (link.whatsappConfirmedAt && link.instagramConfirmedAt) {
      return link.sharePreferences ? 'Preferencias compartidas con permiso' : 'Verificado en ambos canales';
    }
    return Date.parse(link.expiresAt) <= Date.now() ? 'Vencido' : 'Pendiente de confirmación';
  }

  private async runIdentityAction(id: string, action: () => Promise<void>) {
    if (this.openedConversationId() !== id || this.identityBusy()) return;
    this.identityBusy.set(true);
    this.identityError.set('');
    try {
      await action();
    } catch (error) {
      if (this.openedConversationId() === id) {
        this.identityError.set(this.apiError(error, 'No se pudo actualizar la verificación de identidad.'));
      }
    } finally {
      if (this.openedConversationId() === id) this.identityBusy.set(false);
    }
  }
  protected readonly policyForm = inject(FormBuilder).nonNullable.group({
    windowDays: [30, [Validators.required, Validators.min(1), Validators.max(365)]],
    productInterest: [0, [Validators.required, Validators.min(0), Validators.max(100)]],
    productSelected: [0, [Validators.required, Validators.min(0), Validators.max(100)]],
    checkout: [0, [Validators.required, Validators.min(0), Validators.max(100)]],
    purchaseRequest: [0, [Validators.required, Validators.min(0), Validators.max(100)]],
    orderCreated: [0, [Validators.required, Validators.min(0), Validators.max(100)]],
  });
  protected readonly policyFields = [
    { key: 'productInterest' as const, signal: 'PRODUCT_INTEREST', label: 'Interés en productos' },
    { key: 'productSelected' as const, signal: 'PRODUCT_SELECTED', label: 'Producto seleccionado' },
    { key: 'checkout' as const, signal: 'CHECKOUT', label: 'Confirmación de compra' },
    { key: 'purchaseRequest' as const, signal: 'PURCHASE_REQUEST', label: 'Intención de compra' },
    { key: 'orderCreated' as const, signal: 'ORDER_CREATED', label: 'Pedido creado' },
  ];
  protected readonly policyState = signal<'idle' | 'loading' | 'ready' | 'error' | 'saving'>('idle');
  protected readonly policyFeedback = signal('');

  protected async loadPolicy() {
    if (this.policyState() === 'loading' || this.policyState() === 'saving') return;
    this.policyState.set('loading');
    this.policyFeedback.set('');
    try {
      const policy = await this.api.getScoringPolicy();
      this.policyForm.controls.windowDays.setValue(policy.windowDays);
      for (const field of this.policyFields) this.policyForm.controls[field.key].setValue(policy.weights[field.signal]);
      this.policyState.set('ready');
    } catch {
      this.policyState.set('error');
    }
  }

  protected async savePolicy() {
    if (this.policyState() !== 'ready' || this.policyForm.invalid) return;
    const values = this.policyForm.getRawValue();
    if (!Object.values(values).every(Number.isInteger)) {
      this.policyFeedback.set('Ingresa valores enteros.');
      return;
    }
    this.policyState.set('saving');
    this.policyFeedback.set('');
    try {
      await this.api.updateScoringPolicy(values);
      this.policyFeedback.set('Reglas guardadas y oportunidades recalculadas.');
      const id = this.openedConversationId();
      if (id) await this.loadScoring(id);
    } catch (error) {
      this.policyFeedback.set(this.apiError(error, 'No se pudieron guardar las reglas. Inténtalo de nuevo.'));
    } finally {
      this.policyState.set('ready');
    }
  }
  private readonly ordersApi = inject(OrdersApiService);
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly assistantApi = inject(ConsoleAssistantApiService);
  private readonly assistantLayout = inject(ConsoleAssistantLayoutService);
  private readonly inboxStream = inject(InboxStreamService);
  private readonly messageList = viewChild<ElementRef<HTMLElement>>('messageList');
  private readonly inboxSearch = viewChild<DsCatalogFilterSearchComponent>('inboxSearch');
  private readonly threadTitle = viewChild<ElementRef<HTMLElement>>('threadTitle');
  private readonly assistantTrigger = viewChild<ElementRef<HTMLButtonElement>>('assistantTrigger');
  private readonly assistantContent = viewChild<TemplateRef<unknown>>('assistantContent');
  private readonly replyInput = viewChild<ElementRef<HTMLTextAreaElement>>('replyInput');
  private assistantRequest = 0;
  protected readonly assistantOpen = computed(() => this.assistantLayout.context()?.onClose === this.onAssistantClosed);
  protected readonly assistantBusy = signal(false);
  protected readonly assistantError = signal(false);
  protected readonly assistantResult = signal<{ text: string; draft: boolean; lastMessageId: string | undefined } | null>(null);
  protected readonly assistantDraftStale = computed(() => {
    const result = this.assistantResult();
    const messages: readonly ConversationDetail['messages'][number][] = this.selected()?.messages ?? [];
    return !!result?.draft && result.lastMessageId !== messages.at(-1)?.id;
  });
  protected readonly hasAssistantContext = computed(() => this.selected()?.messages.some(message => message.body.trim()) ?? false);
  private threadStale = false;
  private listRequest = 0;
  private threadRequest = 0;
  private readonly replyDrafts = new Map<string, string>();

  readonly conversations = signal<ConversationListItem[]>([]);
  readonly selected = signal<ConversationDetail | null>(null);
  readonly scoring = signal<{ id: string; data?: ConversationScoring | null; error?: boolean } | null>(null);
  protected readonly scoreCorrectionBusy = signal(false);
  protected readonly scoreCorrectionFeedback = signal<{ error: boolean; text: string } | null>(null);
  private scoreCorrectionAttempt: { conversationId: string; points: number; reason: string; correctionId: string } | null = null;
  protected readonly customerProfile = signal<{ id: string; data?: ConversationCustomerProfile; error?: boolean } | null>(null);
  private readonly reminderRequest = signal<object | null>(null);
  protected readonly reminderBusy = computed(() => this.reminderRequest() !== null);
  protected readonly reminderFeedback = signal<{ error: boolean; text: string } | null>(null);
  protected readonly preferenceChange = signal<{ id: string; busy: boolean; error?: string } | null>(null);
  protected readonly reminderLabels: Record<string, string> = {
    SCHEDULED: 'Programado', PROCESSING: 'En proceso', SENT: 'Aceptado por WhatsApp',
    CANCELLED: 'Cancelado', SKIPPED: 'Omitido', FAILED: 'Requiere revisión', EXPIRED: 'Vencido',
  };
  protected readonly whatsappDeliveryLabels = {
    FAILED: 'WhatsApp informó un fallo de entrega',
    DELIVERED: 'Entregado',
    READ: 'Leído',
  };
  protected readonly reminderReasonLabels: Record<string, string> = {
    OPERATOR_CANCELLED: 'El equipo canceló el recordatorio.',
    ORDER_NO_LONGER_PENDING: 'El pedido ya no está pendiente de pago.',
    OPT_OUT: 'El cliente pidió dejar de recibir recordatorios.',
    BUYER_REPLIED: 'El cliente volvió a responder en la conversación.',
    HUMAN_INTERVENTION: 'La conversación pasó a atención del equipo.',
    CONSENT_SUPERSEDED: 'La conversación cambió después de autorizar el recordatorio.',
    WINDOW_CLOSED: 'La ventana autorizada de WhatsApp terminó.',
    TEMPLATE_UNAVAILABLE: 'WhatsApp no tiene disponible la plantilla aprobada para este recordatorio.',
    CHANNEL_UNAVAILABLE: 'El canal no estaba disponible.',
    PLAN_UNAVAILABLE: 'El plan no permitía enviar el recordatorio.',
    ITEMS_UNAVAILABLE: 'Los productos del pedido requieren revisar su disponibilidad.',
    DELIVERY_UNCONFIRMED: 'El proveedor no confirmó el envío. Revisa la conversación antes de contactar al cliente.',
  };
  protected readonly handoffLabels: Record<string, string> = {
    complaint: 'El cliente presentó un reclamo.',
    order_complaint: 'El cliente necesita ayuda con un pedido.',
    buyer_request: 'El cliente solicitó hablar con el equipo.',
    shipping_rate_unavailable: 'El equipo debe coordinar la entrega.',
    payment_provider_missing: 'El equipo debe revisar el medio de pago.',
    manual_payment_checkout: 'El equipo debe coordinar el pago manual.',
    cancel_order_review: 'El equipo debe revisar la cancelación del pedido.',
    existing_order_review: 'El equipo debe revisar un pedido existente.',
    delivery_uncertain: 'El envío de la respuesta requiere revisión.',
    interrupted_turn: 'La atención se interrumpió y requiere revisión.',
    turn_failed: 'La atención requiere revisión.',
  };
  protected readonly nextActionLabels: Record<string, string> = {
    understand_need: 'Precisar qué necesita el cliente.',
    search_products: 'Buscar productos que respondan a su consulta.',
    help_customer_choose: 'Ayudar al cliente a elegir entre los productos presentados.',
    ask_critical_question: 'Completar los datos pendientes antes de continuar la compra.',
    initiate_checkout: 'Confirmar la selección y los datos del pedido.',
    handle_objection: 'Resolver la objeción del cliente antes de continuar.',
    quote_shipping: 'Consultar las condiciones de entrega.',
    verify_payment: 'Revisar el estado del pago del pedido.',
    handoff_to_human: 'El equipo debe revisar la conversación y responder al cliente.',
  };
  protected readonly scoringLabels: Record<string, string> = {
    NEW: 'Nueva', DISCOVERY: 'Descubrimiento', QUALIFICATION: 'Evaluación',
    PRODUCT_SEARCH: 'Búsqueda', RECOMMENDATION: 'Recomendación', OBJECTION_HANDLING: 'Objeciones',
    PRODUCT_SELECTED: 'Selección', CHECKOUT: 'Confirmación', PAYMENT_PENDING: 'Pago pendiente',
    WON: 'Ganada', LOST: 'Perdida', HUMAN_HANDOFF: 'Derivación',
    OPEN: 'Abierta', ABANDONED: 'Abandonada', PROSPECT: 'Prospecto', RETURNING: 'Recurrente',
    NEGATIVE: 'Negativo', UNKNOWN: 'Sin determinar', URGENT: 'Urgente', HIGH: 'Alta', NORMAL: 'Normal',
    HUMAN: 'Atención manual', TEAM: 'Equipo', AGO: 'Ago',
    UNQUALIFIED: 'Sin calificar', COLD: 'Frío', WARM: 'Tibio', INTERESTED: 'Interesado',
    HOT: 'Caliente', READY_TO_BUY: 'Listo para comprar',
    PRODUCT_INTEREST: 'Interés en productos', PURCHASE_REQUEST: 'Intención de compra',
    ORDER_CREATED: 'Pedido creado', MANUAL_CORRECTION: 'Corrección manual',
  };

  protected async loadScoring(id: string) {
    const request = { id };
    this.scoring.set(request);
    try {
      const data = await this.api.getScoring(id);
      if (this.scoring() === request) this.scoring.set({ id, data });
    } catch {
      if (this.scoring() === request) this.scoring.set({ id, error: true });
    }
  }

  protected async correctScore(event: Event, id: string, rawPoints: string, rawReason: string) {
    event.preventDefault();
    if (this.scoreCorrectionBusy() || this.openedConversationId() !== id) return;
    const points = Number(rawPoints);
    const reason = rawReason.trim();
    if (!rawPoints.trim() || !Number.isInteger(points) || points < -100 || points > 100 || reason.length < 3 || reason.length > 160) {
      this.scoreCorrectionFeedback.set({ error: true, text: 'Ingresa puntos enteros entre -100 y 100 y un motivo de 3 a 160 caracteres.' });
      return;
    }
    let attempt = this.scoreCorrectionAttempt;
    if (!attempt || attempt.conversationId !== id || attempt.points !== points || attempt.reason !== reason) {
      attempt = { conversationId: id, points, reason, correctionId: crypto.randomUUID() };
      this.scoreCorrectionAttempt = attempt;
    }
    this.scoreCorrectionBusy.set(true);
    this.scoreCorrectionFeedback.set(null);
    try {
      await this.api.correctScoring(id, { points, reason, correctionId: attempt.correctionId });
      if (this.destroyRef.destroyed || this.openedConversationId() !== id) return;
      this.scoreCorrectionFeedback.set({ error: false, text: 'Corrección registrada.' });
      await this.loadScoring(id);
    } catch (error) {
      if (!this.destroyRef.destroyed && this.openedConversationId() === id) {
        this.scoreCorrectionFeedback.set({ error: true, text: this.apiError(error, 'No se pudo registrar la corrección. Inténtalo de nuevo.') });
      }
    } finally {
      if (!this.destroyRef.destroyed && this.openedConversationId() === id) this.scoreCorrectionBusy.set(false);
    }
  }

  protected async loadCustomerProfile(id: string) {
    const request = { id };
    this.customerProfile.set(request);
    try {
      const data = await this.api.getCustomerProfile(id);
      if (!this.destroyRef.destroyed && this.customerProfile() === request) this.customerProfile.set({ id, data });
    } catch {
      if (!this.destroyRef.destroyed && this.customerProfile() === request) this.customerProfile.set({ id, error: true });
    }
  }

  protected async changePreference(id: string, statedAt: string, value: string | null) {
    if (this.customerProfile()?.id !== id || this.preferenceChange()?.busy) return;
    const request = { id, busy: true };
    this.preferenceChange.set(request);
    try {
      await this.api.changeCustomerPreference(id, statedAt, value);
      if (this.preferenceChange() === request && this.customerProfile()?.id === id) {
        await this.loadCustomerProfile(id);
      }
    } catch {
      if (this.preferenceChange() === request) {
        this.preferenceChange.set({ id, busy: false, error: 'No se pudo cambiar la preferencia. Actualiza el perfil o vuelve a intentarlo.' });
      }
    } finally {
      if (this.preferenceChange() === request) this.preferenceChange.set(null);
    }
  }

  protected scheduleReminder(event: Event, id: string, localDate: string) {
    event.preventDefault();
    const option = this.customerProfile()?.data?.paymentReminderScheduling;
    if (!option || this.customerProfile()?.id !== id || this.reminderBusy()) return;
    const time = new Date(localDate).getTime();
    if (!Number.isFinite(time) || time < Date.now() + 60_000 || time >= Date.parse(option.closesAt)) {
      this.reminderFeedback.set({ error: true, text: 'Elige una hora al menos un minuto en el futuro y antes del cierre de la ventana.' });
      return;
    }
    return this.updateReminder(id, async () => {
      await this.api.schedulePaymentReminder(id, option.consentMessageId, new Date(time).toISOString());
      return 'Recordatorio programado.';
    });
  }

  protected cancelReminder(id: string, reminderId: string) {
    return this.updateReminder(id, async () => {
      const reminder = await this.api.cancelPaymentReminder(id, reminderId);
      return reminder.status === 'CANCELLED'
        ? 'Recordatorio cancelado.'
        : 'El recordatorio ya cambió de estado.';
    });
  }

  protected optOutReminders(id: string) {
    return this.updateReminder(id, async () => {
      await this.api.optOutPaymentReminders(id);
      return 'Se registró la baja y se cancelaron los recordatorios pendientes.';
    });
  }

  private async updateReminder(id: string, action: () => Promise<string>) {
    if (this.reminderBusy() || this.openedConversationId() !== id) return;
    const request = {};
    const active = () => !this.destroyRef.destroyed && this.reminderRequest() === request;
    this.reminderRequest.set(request);
    this.reminderFeedback.set(null);
    try {
      const text = await action();
      if (!active()) return;
      this.reminderFeedback.set({ error: false, text });
      await this.loadCustomerProfile(id);
    } catch (error) {
      if (active()) this.reminderFeedback.set({
        error: true, text: this.apiError(error, 'No se pudo actualizar el recordatorio. Inténtalo de nuevo.'),
      });
    } finally {
      if (active()) this.reminderRequest.set(null);
    }
  }
  readonly messageTimeline = computed(() => {
    const messages: readonly ConversationDetail['messages'][number][] = this.selected()?.messages ?? [];
    const timeline = messages.map(message => {
      const timestamp = new Date(message.createdAt);
      return { message, day: MESSAGE_DATE.format(timestamp), time: timestamp.getTime() };
    });
    const continuesGroup = (previous?: typeof timeline[number], current?: typeof timeline[number]) =>
      !!previous && !!current && previous.day === current.day &&
      previous.message.authorType === current.message.authorType &&
      previous.message.direction === current.message.direction &&
      current.message.authorType !== 'SYSTEM' &&
      current.time - previous.time <= MESSAGE_GROUP_INTERVAL_MS;

    return timeline.map((entry, index) => ({
      message: entry.message,
      dateLabel: entry.day !== timeline[index - 1]?.day ? entry.day : null,
      groupedWithPrevious: continuesGroup(timeline[index - 1], entry),
      groupedWithNext: continuesGroup(entry, timeline[index + 1]),
    }));
  });
  readonly products = signal<ProductOption[]>([]);
  readonly loadingList = signal(true);
  protected readonly hasLoadedList = signal(false);
  readonly loadingThread = signal(false);
  readonly openedConversationId = signal<string | null>(null);
  readonly listError = signal(false);
  readonly threadError = signal(false);
  readonly updatingThread = signal(false);
  readonly sending = signal(false);
  readonly creatingOrder = signal(false);
  readonly orderModalOpen = signal(false);
  readonly filterUnattended = signal(false);
  protected readonly filterAssignedToMe = signal(false);
  protected readonly assignmentMembers = signal<Awaited<ReturnType<MessagingApiService['assignmentMembers']>> | null>(null);
  protected readonly assignmentLoad = signal<'idle' | 'loading' | 'error'>('idle');
  readonly filterSales = signal(false);
  readonly filterScheduledReminder = signal(false);
  readonly filterReadyToBuy = signal(false);
  protected readonly filterChannel = signal('');
  protected readonly filterStage = signal('');
  protected readonly filterOpportunity = signal('');
  protected readonly channelOptions = ['WHATSAPP', 'INSTAGRAM', 'TIKTOK_LIVE'];
  protected readonly stageOptions = [
    'NEW', 'DISCOVERY', 'QUALIFICATION', 'PRODUCT_SEARCH', 'RECOMMENDATION', 'OBJECTION_HANDLING',
    'PRODUCT_SELECTED', 'CHECKOUT', 'PAYMENT_PENDING', 'WON', 'LOST', 'HUMAN_HANDOFF',
  ];
  protected readonly opportunityOptions = ['OPEN', 'WON', 'LOST', 'ABANDONED'];
  protected readonly inboxFilterPanel = signal('closed');
  private readonly inboxFilterGroups = [
    { value: 'channel', label: 'Canal' }, { value: 'stage', label: 'Etapa de oportunidad' },
    { value: 'opportunity', label: 'Estado de oportunidad' },
    { value: 'mine', label: 'Asignadas a mí' },
    { value: 'unattended', label: 'Sin atender' }, { value: 'sales', label: 'Ventas' },
    { value: 'reminder', label: 'Con recordatorio' }, { value: 'ready', label: 'Listas para comprar' },
  ];
  protected readonly inboxFilterTitle = computed(() =>
    this.inboxFilterGroups.find(group => group.value === this.inboxFilterPanel())?.label ?? 'Filtros');
  protected readonly inboxFilterChoices = computed(() => {
    switch (this.inboxFilterPanel()) {
      case 'channel': return this.channelOptions.map(value => ({ value, label: this.channelLabel(value), selected: this.filterChannel() === value }));
      case 'stage': return this.stageOptions.map(value => ({ value, label: this.scoringLabels[value], selected: this.filterStage() === value }));
      case 'opportunity': return this.opportunityOptions.map(value => ({ value, label: this.scoringLabels[value], selected: this.filterOpportunity() === value }));
      default: return this.inboxFilterGroups;
    }
  });
  protected readonly inboxFilterChips = computed(() => [
    { key: 'channel', label: this.filterChannel() && this.channelLabel(this.filterChannel()) },
    { key: 'stage', label: this.scoringLabels[this.filterStage()] },
    { key: 'opportunity', label: this.scoringLabels[this.filterOpportunity()] },
    { key: 'mine', label: this.filterAssignedToMe() ? 'Asignadas a mí' : '' },
    { key: 'unattended', label: this.filterUnattended() ? 'Sin atender' : '' },
    { key: 'sales', label: this.filterSales() ? 'Ventas' : '' },
    { key: 'reminder', label: this.filterScheduledReminder() ? 'Con recordatorio' : '' },
    { key: 'ready', label: this.filterReadyToBuy() ? 'Listas para comprar' : '' },
  ].filter(chip => chip.label));

  protected chooseInboxFilter(value: string) {
    const panel = this.inboxFilterPanel();
    if (panel === 'groups' && ['channel', 'stage', 'opportunity'].includes(value)) {
      this.inboxFilterPanel.set(value);
      return;
    }
    this.applyInboxFilter(panel === 'groups' ? value : panel, value);
    this.inboxFilterPanel.set('closed');
  }

  protected applyInboxFilter(key: string, value = '') {
    switch (key) {
      case 'channel': return this.updateOpportunityFilters(value, this.filterStage(), this.filterOpportunity());
      case 'stage': return this.updateOpportunityFilters(this.filterChannel(), value, this.filterOpportunity());
      case 'opportunity': return this.updateOpportunityFilters(this.filterChannel(), this.filterStage(), value);
      case 'mine':
        this.filterAssignedToMe.update(current => !current);
        this.syncFiltersToUrl(this.openedConversationId() ?? undefined);
        return void this.loadList();
      case 'unattended': return this.toggleUnattendedFilter();
      case 'sales': return this.toggleSalesFilter();
      case 'reminder': return this.toggleScheduledReminderFilter();
      case 'ready': return this.toggleReadyToBuyFilter();
    }
  }

  protected closeInboxFilterOnBlur(event: FocusEvent) {
    const container = event.currentTarget as HTMLElement;
    if (event.relatedTarget instanceof Node && container.contains(event.relatedTarget)) return;
    this.inboxFilterPanel.set('closed');
  }

  protected onInboxFilterKeydown(event: KeyboardEvent, search: HTMLInputElement) {
    if (event.key === 'Escape' && this.inboxFilterPanel() !== 'closed') {
      event.preventDefault();
      search.focus({ preventScroll: true });
      this.inboxFilterPanel.set('closed');
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const container = event.currentTarget as HTMLElement;
    const options = Array.from(container.querySelectorAll<HTMLElement>('[data-filter-option]'));
    const index = options.findIndex(option => option === event.target);
    if (event.target !== search && index < 0) return;
    event.preventDefault();
    const direction = event.key === 'ArrowDown' ? 1 : -1;
    if (!options.length) {
      this.inboxFilterPanel.set('groups');
      afterNextRender(() => container.querySelector<HTMLElement>('[data-filter-option]')?.focus(), { injector: this.injector });
      return;
    }
    const next = index < 0 ? (direction === 1 ? 0 : options.length - 1) : (index + direction + options.length) % options.length;
    options[next].focus();
  }
  protected readonly hasFilters = computed(() => Boolean(this.query() || this.filterSales() ||
    this.filterAssignedToMe() || this.filterUnattended() || this.filterScheduledReminder() || this.filterReadyToBuy() || this.filterChannel() || this.filterStage() || this.filterOpportunity()));
  readonly query = signal('');
  readonly errorMessage = signal<string | null>(null);
  readonly notice = signal<string | null>(null);
  readonly lastOrderId = signal<string | null>(null);
  readonly templates = signal<MessageTemplate[]>([]);
  readonly loadingTemplates = signal(false);
  readonly templatesError = signal<string | null>(null);
  readonly templateVariables = signal<string[]>([]);
  readonly selectedTemplateId = signal('');
  readonly selectedTemplate = computed(() => this.templates().find(item => item.id === this.selectedTemplateId()));
  readonly templateReady = computed(() => {
    const template = this.selectedTemplate();
    return Boolean(template && !template.unsupportedReason && !this.loadingTemplates() &&
      this.templateVariables().length === template.parameterNames.length &&
      this.templateVariables().every(value => value.trim() && !/[\r\n\t]/.test(value)));
  });

  readonly composer = this.fb.nonNullable.group({
    text: ['', [Validators.required, Validators.minLength(1)]],
  });

  readonly orderForm = this.fb.nonNullable.group({
    productId: ['', Validators.required],
    quantity: [1, [Validators.required, Validators.min(1)]],
    createPaymentLink: [true],
    sendLinkToChat: [true],
  });

  readonly canSend = computed(() => {
    const thread = this.selected();
    return Boolean(thread?.messagingWindow.canSendFreeForm);
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      if (this.assistantOpen()) this.assistantLayout.closeContext(false);
    });
    let initialRoute = true;
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const assignedToMe = params.get('assignedToMe') === '1';
      const unattended = params.get('unattended') === '1';
      const sales = params.get('sale') === '1';
      const scheduledReminder = params.get('reminder') === '1';
      const readyToBuy = params.get('readyToBuy') === '1';
      const query = params.get('q') ?? '';
      const channel = this.channelOptions.find(value => value === params.get('channel')) ?? '';
      const stage = this.stageOptions.find(value => value === params.get('stage')) ?? '';
      const opportunity = this.opportunityOptions.find(value => value === params.get('opportunityStatus')) ?? '';
      const filtersChanged = assignedToMe !== this.filterAssignedToMe() || unattended !== this.filterUnattended()
        || sales !== this.filterSales()
        || scheduledReminder !== this.filterScheduledReminder()
        || readyToBuy !== this.filterReadyToBuy()
        || query !== this.query()
        || channel !== this.filterChannel()
        || stage !== this.filterStage()
        || opportunity !== this.filterOpportunity();
      this.filterAssignedToMe.set(assignedToMe);
      this.filterUnattended.set(unattended);
      this.filterSales.set(sales);
      this.filterScheduledReminder.set(scheduledReminder);
      this.filterReadyToBuy.set(readyToBuy);
      this.query.set(query);
      this.filterChannel.set(channel);
      this.filterStage.set(stage);
      this.filterOpportunity.set(opportunity);
      if (initialRoute || filtersChanged) void this.loadList();
      initialRoute = false;
      const openId = params.get('conversation');
      if (openId && openId !== this.openedConversationId()) {
        void this.openConversation(openId);
      }
    });
    void this.loadProducts();

    this.inboxStream
      .events()
      .pipe(
        tap((event) => {
          const current = this.selected();
          if (event.kind === 'reconnected' || event.conversationId === current?.id) {
            this.threadStale = true;
          }
        }),
        auditTime(REFRESH_WINDOW_MS),
        takeUntilDestroyed(),
      )
      .subscribe(() => void this.applyLiveUpdate());
  }

  private async applyLiveUpdate(): Promise<void> {
    const current = this.threadStale ? this.selected() : null;
    this.threadStale = false;
    await Promise.all([
      this.loadList(true),
      current ? this.refreshThread(current.id) : Promise.resolve(),
    ]);
  }

  /** Refetches the open thread without the loading state and follows new messages. */
  private async refreshThread(id: string): Promise<void> {
    try {
      const list = this.messageList()?.nativeElement;
      const follow =
        !list || list.scrollHeight - list.scrollTop - list.clientHeight < FOLLOW_THRESHOLD_PX;
      const thread = await this.api.getConversation(id);
      if (this.openedConversationId() !== id || this.selected()?.id !== id) return;
      this.selected.set(thread);
      if (follow) this.scrollToLatest();
    } catch {
      // The next event or a manual reload retries; the current thread stays visible.
    }
  }

  private scrollToLatest(): void {
    afterNextRender(
      () => {
        const list = this.messageList()?.nativeElement;
        if (list) list.scrollTop = list.scrollHeight;
      },
      { injector: this.injector },
    );
  }

  async loadTemplates(): Promise<void> {
    const thread = this.selected();
    if (!thread || thread.channel.type !== 'WHATSAPP') return;
    const request = this.threadRequest;
    this.loadingTemplates.set(true);
    this.templatesError.set(null);
    this.templates.set([]);
    this.selectedTemplateId.set('');
    this.templateVariables.set([]);
    try {
      const data = await this.api.listTemplates(thread.id);
      if (request !== this.threadRequest || this.destroyRef.destroyed) return;
      this.templates.set(data);
      this.onTemplateChange(data.find(item => !item.unsupportedReason)?.id ?? data[0]?.id ?? '');
    } catch (error) {
      if (request !== this.threadRequest || this.destroyRef.destroyed) return;
      this.templatesError.set(this.apiError(error, 'No pudimos cargar las plantillas de WhatsApp.'));
    } finally {
      if (request === this.threadRequest) this.loadingTemplates.set(false);
    }
  }

  async loadProducts(): Promise<void> {
    try {
      this.products.set(
        (await this.ordersApi.listProducts()).filter((item) => item.isAvailable),
      );
    } catch {
      this.products.set([]);
    }
  }

  /** `silent` refreshes in place (live updates) without the loading or error states. */
  async loadList(silent = false): Promise<void> {
    if (this.destroyRef.destroyed) return;
    const request = ++this.listRequest;
    if (!silent) {
      this.loadingList.set(true);
      this.listError.set(false);
    }
    try {
      const data = await this.api.listConversations({
        q: this.query() || undefined,
        unattended: this.filterUnattended() || undefined,
        ...(this.filterAssignedToMe() && { assignedToMe: true }),
        salesOnly: this.filterSales() || undefined,
        scheduledReminder: this.filterScheduledReminder() || undefined,
        readyToBuy: this.filterReadyToBuy() || undefined,
        channelType: this.filterChannel() || undefined,
        stage: this.filterStage() || undefined,
        opportunityStatus: this.filterOpportunity() || undefined,
      });
      if (request !== this.listRequest || this.destroyRef.destroyed) return;
      this.conversations.set([...data].sort((left, right) => {
        const leftMessage = left.messages[0];
        const rightMessage = right.messages[0];
        if (!leftMessage || !rightMessage) return Number(Boolean(rightMessage)) - Number(Boolean(leftMessage));
        return Date.parse(rightMessage.createdAt) - Date.parse(leftMessage.createdAt);
      }));
      this.hasLoadedList.set(true);
      this.listError.set(false);
    } catch {
      if (request === this.listRequest && !silent) this.listError.set(true);
    } finally {
      if (request === this.listRequest) this.loadingList.set(false);
    }
  }

  async openConversation(id: string, focusTitle = false): Promise<void> {
    if (this.destroyRef.destroyed) return;
    this.resetAssistantContext();
    const request = ++this.threadRequest;
    this.switchConversation(id);
    this.loadingThread.set(true);
    this.threadError.set(false);
    this.notice.set(null);
    this.errorMessage.set(null);
    this.templates.set([]);
    this.selectedTemplateId.set('');
    this.templateVariables.set([]);
    this.templatesError.set(null);
    this.loadingTemplates.set(false);
    try {
      const thread = await this.api.getConversation(id);
      if (request !== this.threadRequest || this.destroyRef.destroyed) return;
      this.selected.set(thread);
      void this.loadTemplates();
      this.syncFiltersToUrl(id);
      this.scrollToLatest();
      if (focusTitle) {
        afterNextRender(() => this.threadTitle()?.nativeElement.focus({ preventScroll: true }), {
          injector: this.injector,
        });
      }
    } catch {
      if (request === this.threadRequest) {
        this.threadError.set(true);
        this.selected.set(null);
      }
    } finally {
      if (request === this.threadRequest) this.loadingThread.set(false);
    }
  }

  closeConversation(): void {
    this.closeAssistant(false);
    this.threadRequest++;
    this.selected.set(null);
    this.switchConversation(null);
    this.loadingThread.set(false);
    this.threadError.set(false);
    this.errorMessage.set(null);
    this.syncFiltersToUrl();
    afterNextRender(() => this.inboxSearch()?.inputElement.focus({ preventScroll: true }), {
      injector: this.injector,
    });
  }

  private switchConversation(id: string | null): void {
    const previous = this.openedConversationId();
    if (previous === id) return;
    this.customerProfile.set(null);
    this.preferenceChange.set(null);
    this.identityStatus.set(null);
    this.identityCommand.set('');
    this.identityError.set('');
    this.identityBusy.set(false);
    this.reminderRequest.set(null);
    this.reminderFeedback.set(null);
    this.scoring.set(null);
    this.scoreCorrectionBusy.set(false);
    this.scoreCorrectionFeedback.set(null);
    const text = this.composer.controls.text.value;
    if (previous && text) this.replyDrafts.set(previous, text);
    if (previous && !text) this.replyDrafts.delete(previous);
    this.composer.reset({ text: id ? this.replyDrafts.get(id) ?? '' : '' });
    this.lastOrderId.set(null);
    this.openedConversationId.set(id);
  }

  protected toggleAssistant(): void {
    if (this.assistantOpen()) {
      this.closeAssistant();
      return;
    }
    const content = this.assistantContent();
    if (!content) return;
    this.assistantLayout.openContext(content, this.onAssistantClosed);
  }

  private readonly onAssistantClosed = (restoreFocus: boolean): void => {
    this.resetAssistantContext();
    if (restoreFocus && !this.destroyRef.destroyed) {
      afterNextRender(() => this.assistantTrigger()?.nativeElement.focus({ preventScroll: true }), { injector: this.injector });
    }
  };

  protected closeAssistant(restoreFocus = true): void {
    if (this.assistantOpen()) this.assistantLayout.closeContext(restoreFocus);
  }

  private resetAssistantContext(): void {
    this.assistantRequest++;
    this.assistantBusy.set(false);
    this.assistantError.set(false);
    this.assistantResult.set(null);
  }

  protected async askAssistant(action: InboxAssistantRequest['action'], question?: string): Promise<void> {
    const thread = this.selected();
    if (!thread || this.loadingThread() || !this.assistantOpen() || this.assistantBusy() || !this.hasAssistantContext()) return;
    if (action === 'draft' && !this.canSend()) return;
    const request = ++this.assistantRequest;
    this.assistantBusy.set(true);
    this.assistantError.set(false);
    this.assistantResult.set(null);

    const messages: readonly ConversationDetail['messages'][number][] = thread.messages;
    const transcript: InboxAssistantRequest['transcript'] = messages
      .filter(message => message.body.trim())
      .slice(-12)
      .map(message => ({
        speaker: message.direction === 'INBOUND' ? 'customer' : 'business',
        text: message.body.trim().slice(0, 500),
      }));

    const isCurrent = () => request === this.assistantRequest && !this.destroyRef.destroyed;
    try {
      const reply = await this.assistantApi.inboxReply({ action, transcript, question: question?.trim().slice(0, 600) });
      if (!isCurrent()) return;
      const text = reply.text?.trim();
      if (!text) {
        this.assistantError.set(true);
        return;
      }
      this.assistantResult.set({ text, draft: action === 'draft', lastMessageId: messages.at(-1)?.id });
    } catch {
      if (isCurrent()) this.assistantError.set(true);
    } finally {
      if (isCurrent()) this.assistantBusy.set(false);
    }
  }

  protected insertAssistantDraft(): void {
    const result = this.assistantResult();
    if (!result?.draft || this.assistantDraftStale() || !this.canSend() || this.sending()) return;
    const control = this.composer.controls.text;
    control.setValue(control.value.trim() ? `${control.value.trimEnd()}\n\n${result.text}` : result.text);
    control.markAsDirty();
    this.closeAssistant(false);
    afterNextRender(() => this.replyInput()?.nativeElement.focus({ preventScroll: true }), { injector: this.injector });
  }

  async toggleAgent(): Promise<void> {
    const thread = this.selected();
    if (!thread) return;
    await this.updateThread({
      agentEnabled: !thread.agentEnabled,
    });
  }

  async toggleSale(event?: Event): Promise<void> {
    const thread = this.selected();
    if (!thread) return;
    const checkbox = event?.target as HTMLInputElement | null;
    if (checkbox) checkbox.checked = thread.markedAsSale;
    await this.updateThread({
      markedAsSale: !thread.markedAsSale,
    });
  }

  async toggleUnattended(event?: Event): Promise<void> {
    const thread = this.selected();
    if (!thread) return;
    const checkbox = event?.target as HTMLInputElement | null;
    if (checkbox) checkbox.checked = thread.markedUnattended;
    await this.updateThread({
      markedUnattended: !thread.markedUnattended,
    });
  }

  protected async flagOpportunityForReview(id: string): Promise<void> {
    const thread = this.selected();
    if (!thread || thread.id !== id || this.updatingThread()) return;
    const needsReview = !thread.markedUnattended;
    await this.updateThread({ markedUnattended: needsReview });
    if (this.openedConversationId() !== id || this.errorMessage()) return;
    this.notice.set(needsReview
      ? 'Oportunidad añadida a Sin atender.'
      : 'Oportunidad retirada de Sin atender.');
    await this.loadScoring(id);
  }

  protected async loadAssignmentMembers(): Promise<void> {
    if (!this.canCorrectScore || this.assignmentLoad() === 'loading') return;
    this.assignmentLoad.set('loading');
    try {
      this.assignmentMembers.set(await this.api.assignmentMembers());
      this.assignmentLoad.set('idle');
    } catch {
      this.assignmentMembers.set(null);
      this.assignmentLoad.set('error');
    }
  }

  protected async saveAssignment(id: string, select: HTMLSelectElement): Promise<void> {
    const thread = this.selected();
    if (thread?.id !== id) return;
    const previous = thread.assignee?.id ?? '';
    const memberId = select.value;
    select.value = previous;
    if (memberId === previous || !this.canCorrectScore || this.updatingThread()) return;
    this.updatingThread.set(true);
    this.errorMessage.set(null);
    try {
      await this.api.assignConversation(id, memberId || null);
      await Promise.all([this.refreshThread(id), this.loadList(true)]);
      if (this.openedConversationId() === id) this.notice.set(memberId ? 'Responsable actualizado.' : 'Conversación sin responsable.');
    } catch (error) {
      this.errorMessage.set(this.apiError(error, 'No se pudo cambiar el responsable. Inténtalo de nuevo.'));
    } finally {
      this.updatingThread.set(false);
    }
  }

  private async updateThread(
    changes: { agentEnabled?: boolean; markedAsSale?: boolean; markedUnattended?: boolean },
  ): Promise<void> {
    const id = this.selected()?.id;
    if (!id || this.updatingThread()) return;
    this.updatingThread.set(true);
    this.errorMessage.set(null);
    try {
      await this.api.updateConversation(id, changes);
      if (changes.markedUnattended !== undefined) {
        const markedUnattended = changes.markedUnattended;
        this.conversations.update(items => this.filterUnattended() && !markedUnattended
          ? items.filter(item => item.id !== id)
          : items.map(item => item.id === id ? { ...item, markedUnattended } : item));
      }
      if (this.openedConversationId() === id) await this.refreshThread(id);
      await this.loadList(true);
      if (this.openedConversationId() === id) this.notice.set('Conversación actualizada.');
    } catch {
      if (this.openedConversationId() === id) {
        this.errorMessage.set('No pudimos actualizar la conversación. Inténtalo de nuevo.');
      }
    } finally {
      this.updatingThread.set(false);
    }
  }

  openCreateOrder(): void {
    this.orderModalOpen.set(true);
    this.orderForm.reset({
      productId: this.products()[0]?.id ?? '',
      quantity: 1,
      createPaymentLink: true,
      sendLinkToChat: true,
    });
  }

  closeCreateOrder(): void {
    if (this.creatingOrder()) return;
    this.orderModalOpen.set(false);
  }

  async createOrder(): Promise<void> {
    if (this.creatingOrder()) return;
    const thread = this.selected();
    if (!thread || this.orderForm.invalid) {
      this.orderForm.markAllAsTouched();
      return;
    }
    const product = this.products().find(
      (item) => item.id === this.orderForm.controls.productId.value,
    );
    if (!product) {
      this.errorMessage.set('Agrega un producto al catálogo primero.');
      return;
    }

    this.creatingOrder.set(true);
    this.errorMessage.set(null);
    try {
      const values = this.orderForm.getRawValue();
      const order = await this.ordersApi.create({
        conversationId: thread.id,
        customerName: thread.contactName ?? undefined,
        customerPhone: thread.contactPhone ?? undefined,
        currency: product.currency,
        items: [
          {
            productId: product.id,
            title: product.name,
            quantity: values.quantity,
            unitCents: product.basePriceCents,
          },
        ],
        createPaymentLink: values.createPaymentLink,
        sendLinkToChat: values.sendLinkToChat,
      });
      this.orderModalOpen.set(false);
      if (this.openedConversationId() === thread.id) {
        this.lastOrderId.set(order.id);
        await this.openConversation(thread.id);
      }
      await this.loadList();
      if (this.openedConversationId() !== thread.id) return;
      this.notice.set(values.createPaymentLink
        ? (values.sendLinkToChat ? 'Pedido creado y enlace de pago enviado al chat.' : 'Pedido creado con enlace de pago.')
        : 'Pedido creado desde la conversación.');
    } catch {
      if (this.openedConversationId() === thread.id) {
        this.errorMessage.set('No se pudo crear el pedido desde el chat.');
      }
    } finally {
      this.creatingOrder.set(false);
    }
  }

  formatMoney(cents: number, currency: string): string {
    return new Intl.NumberFormat('es-PE', {
      style: 'currency',
      currency,
    }).format(cents / 100);
  }

  async send(): Promise<void> {
    if (this.sending()) return;
    const thread = this.selected();
    if (!thread || this.composer.invalid || !this.composer.controls.text.value.trim() || !this.canSend()) {
      this.composer.markAllAsTouched();
      return;
    }
    this.sending.set(true);
    this.errorMessage.set(null);
    try {
      const result = await this.api.sendMessage(
        thread.id,
        this.composer.controls.text.value.trim(),
      );
      this.replyDrafts.delete(thread.id);
      if (this.openedConversationId() === thread.id) {
        this.composer.reset({ text: '' });
        await this.openConversation(thread.id);
      }
      await this.loadList();
      if (this.openedConversationId() === thread.id) this.notice.set(result.notice);
    } catch {
      if (this.openedConversationId() === thread.id) {
        this.errorMessage.set(
          'No se pudo enviar. Revisa la ventana de 24h de Meta o el estado del canal.',
        );
      }
    } finally {
      this.sending.set(false);
    }
  }

  onTemplateChange(value: string): void {
    this.selectedTemplateId.set(value);
    this.templateVariables.set(this.selectedTemplate()?.parameterNames.map(() => '') ?? []);
  }

  onTemplateVariable(index: number, value: string): void {
    this.templateVariables.update(values => values.map((current, i) => i === index ? value : current));
  }

  private apiError(error: unknown, fallback: string): string {
    return error instanceof HttpErrorResponse && typeof error.error?.message === 'string'
      ? error.error.message : fallback;
  }

  async sendTemplate(): Promise<void> {
    if (this.sending()) return;
    const thread = this.selected();
    const templateId = this.selectedTemplateId();
    if (!thread || !templateId || !this.templateReady()) return;
    this.sending.set(true);
    this.errorMessage.set(null);
    try {
      const result = await this.api.sendTemplate(thread.id, {
        templateId,
        variables: this.templateVariables(),
      });
      if (this.openedConversationId() === thread.id) await this.openConversation(thread.id);
      await this.loadList();
      if (this.openedConversationId() === thread.id) this.notice.set(result.notice);
    } catch (error) {
      if (this.openedConversationId() === thread.id) {
        this.errorMessage.set(
          this.apiError(error, 'No se pudo enviar la plantilla. Revisa el canal WhatsApp.'),
        );
      }
    } finally {
      this.sending.set(false);
    }
  }

  onSearch(value: string): void {
    this.query.set(value);
    this.syncFiltersToUrl(this.selected()?.id);
    void this.loadList();
  }

  clearFilters(): void {
    this.query.set('');
    this.filterUnattended.set(false);
    this.filterAssignedToMe.set(false);
    this.filterSales.set(false);
    this.filterScheduledReminder.set(false);
    this.filterReadyToBuy.set(false);
    this.filterChannel.set('');
    this.filterStage.set('');
    this.filterOpportunity.set('');
    this.syncFiltersToUrl(this.openedConversationId() ?? undefined);
    void this.loadList();
  }

  protected updateOpportunityFilters(channel: string, stage: string, opportunity: string): void {
    this.filterChannel.set(channel);
    this.filterStage.set(stage);
    this.filterOpportunity.set(opportunity);
    this.syncFiltersToUrl(this.openedConversationId() ?? undefined);
    void this.loadList();
  }

  toggleUnattendedFilter(): void {
    this.filterUnattended.update((value) => !value);
    this.syncFiltersToUrl(this.selected()?.id);
    void this.loadList();
  }

  toggleSalesFilter(): void {
    this.filterSales.update((value) => !value);
    this.syncFiltersToUrl(this.selected()?.id);
    void this.loadList();
  }

  toggleScheduledReminderFilter(): void {
    this.filterScheduledReminder.update(value => !value);
    this.syncFiltersToUrl(this.selected()?.id);
    void this.loadList();
  }

  toggleReadyToBuyFilter(): void {
    this.filterReadyToBuy.update(value => !value);
    this.syncFiltersToUrl(this.openedConversationId() ?? undefined);
    void this.loadList();
  }

  channelLabel(type: string): string {
    switch (type) {
      case 'WHATSAPP': return 'WhatsApp';
      case 'INSTAGRAM': return 'Instagram';
      case 'TIKTOK_LIVE': return 'TikTok LIVE';
      default: return 'Canal';
    }
  }

  channelIcon(type: string): DsIconName {
    switch (type) {
      case 'WHATSAPP': return 'whatsapp';
      case 'INSTAGRAM': return 'instagram';
      case 'TIKTOK_LIVE': return 'radio';
      default: return 'message';
    }
  }

  orderStatusLabel(status: string): string {
    switch (status) {
      case 'DRAFT':
        return 'Borrador';
      case 'PENDING_PAYMENT':
        return 'Pago pendiente';
      case 'PAID':
        return 'Pagado';
      case 'FULFILLING':
        return 'Preparando';
      case 'SHIPPED':
        return 'Enviado';
      case 'COMPLETED':
        return 'Completado';
      case 'CANCELLED':
        return 'Cancelado';
      default:
        return status;
    }
  }

  paymentStatusLabel(status: string | null): string {
    switch (status) {
      case 'PENDING':
        return 'Cobro pendiente';
      case 'SUCCEEDED':
        return 'Cobro confirmado';
      case 'FAILED':
        return 'Cobro fallido';
      case 'CANCELLED':
        return 'Cobro cancelado';
      default:
        return 'Sin pago';
    }
  }

  private syncFiltersToUrl(conversationId?: string): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        unattended: this.filterUnattended() ? '1' : null,
        assignedToMe: this.filterAssignedToMe() ? '1' : null,
        sale: this.filterSales() ? '1' : null,
        reminder: this.filterScheduledReminder() ? '1' : null,
        readyToBuy: this.filterReadyToBuy() ? '1' : null,
        q: this.query() || null,
        channel: this.filterChannel() || null,
        stage: this.filterStage() || null,
        opportunityStatus: this.filterOpportunity() || null,
        conversation: conversationId ?? null,
      },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  preview(item: ConversationListItem): string {
    return item.messages[0]?.body.replace(/(^|\s)([*_~])([^\s*_~](?:[^\n]*?[^\s*_~])?)\2(?=\s|[.,;:!?·)]|$)/g, '$1$3').replace(/\s+/g, ' ').trim() || 'Sin mensajes';
  }

  initials(item: ConversationListItem | ConversationDetail): string {
    const initials = item.contactName
      ?.replace(/\([^)]*\)/gu, ' ')
      .split(/\s+/u)
      .flatMap((word) => word.match(/\p{L}\p{M}*/u) ?? [])
      .slice(0, 2)
      .join('')
      .toUpperCase();
    if (initials) return initials;
    return item.contactPhone?.replace(/\D/g, '').slice(-2) || '?';
  }

  /** Photo URL when the message is a product image sent by the agent. */
  messageImage(message: ConversationDetail['messages'][number]): string | null {
    const meta = message.metadata;
    return meta?.kind === 'image' && typeof meta.imageUrl === 'string' ? meta.imageUrl : null;
  }

  /** Payment link the buyer received as a button under this message (older messages carry it in the text). */
  messagePaymentLink(message: ConversationDetail['messages'][number]): string | null {
    const url = message.metadata?.checkoutUrl;
    return typeof url === 'string' && !message.body.includes(url) ? url : null;
  }

  messageTools(
    message: ConversationDetail['messages'][number],
  ): Array<{ name: string; status: string; summary: string }> {
    const tools = message.metadata?.tools;
    if (!Array.isArray(tools)) return [];
    return tools.filter(
      (tool) =>
        tool &&
        typeof tool === 'object' &&
        typeof tool.name === 'string' &&
        typeof tool.summary === 'string',
    );
  }

  toolLabel(name: string): string {
    switch (name) {
      case 'search_catalog':
      case 'search_products':
        return 'Catálogo';
      case 'get_product_availability':
        return 'Precio / stock';
      case 'create_order':
        return 'Pedido';
      case 'create_payment_link':
        return 'Link de pago';
      case 'quote_shipping':
        return 'Envío';
      case 'lookup_faq':
        return 'Preguntas frecuentes';
      case 'escalate':
        return 'Derivó a asesor';
      default:
        return 'Consulta del vendedor';
    }
  }
}
