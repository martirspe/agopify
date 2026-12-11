import {
  DsQuantityComponent, DsNotifyDirective, DsToastComponent,
  DsBannerComponent,
  DsButtonComponent,
  DsCheckboxComponent,
  DsEmptyStateComponent,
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
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { auditTime, tap } from 'rxjs';
import { InboxStreamService } from '../../core/api/inbox-stream.service';
import { ChatComposerInputDirective } from '../../shared/chat-composer-input.directive';
import { ChatVoiceButton } from '../get-started/chat-voice-button';
import { ConsoleAssistantLayoutService } from '../../layout/console-assistant-layout.service';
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

@Component({
  selector: 'app-messages-page',
  standalone: true,
  imports: [
    DsQuantityComponent, DsNotifyDirective, DsToastComponent,
    ReactiveFormsModule,
    DatePipe,
    NgTemplateOutlet,
    RouterLink,
    ChatComposerInputDirective,
    ChatVoiceButton,
    DsBannerComponent,
    DsButtonComponent,
    DsCheckboxComponent,
    DsEmptyStateComponent,
    DsIconComponent,
    DsLinkComponent,
    DsMenuComponent,
    DsModalDirective,
    DsPageHeaderComponent,
    DsSelectComponent,
  ],
  templateUrl: './messages.page.html',
  styleUrl: './messages.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MessagesPage {
  private readonly api = inject(MessagingApiService);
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
  private readonly inboxSearch = viewChild<ElementRef<HTMLInputElement>>('inboxSearch');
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
  protected readonly customerProfile = signal<{ id: string; data?: ConversationCustomerProfile; error?: boolean } | null>(null);
  protected readonly reminderLabels: Record<string, string> = {
    SCHEDULED: 'Programado', PROCESSING: 'En proceso', SENT: 'Enviado',
    CANCELLED: 'Cancelado', SKIPPED: 'Omitido', FAILED: 'Requiere revisión', EXPIRED: 'Vencido',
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
  readonly messageTimeline = computed(() => {
    let previousDay: string | undefined;
    const messages: readonly ConversationDetail['messages'][number][] = this.selected()?.messages ?? [];
    return messages.map(message => {
      const day = MESSAGE_DATE.format(new Date(message.createdAt));
      const dateLabel = day !== previousDay ? day : null;
      previousDay = day;
      return { message, dateLabel };
    });
  });
  readonly products = signal<ProductOption[]>([]);
  readonly loadingList = signal(true);
  readonly loadingThread = signal(false);
  readonly openedConversationId = signal<string | null>(null);
  readonly listError = signal(false);
  readonly threadError = signal(false);
  readonly updatingThread = signal(false);
  readonly sending = signal(false);
  readonly creatingOrder = signal(false);
  readonly orderModalOpen = signal(false);
  readonly filterUnattended = signal(false);
  readonly filterSales = signal(false);
  protected readonly filterChannel = signal('');
  protected readonly filterStage = signal('');
  protected readonly filterOpportunity = signal('');
  protected readonly channelOptions = ['WHATSAPP', 'INSTAGRAM', 'TIKTOK_LIVE'];
  protected readonly stageOptions = [
    'NEW', 'DISCOVERY', 'QUALIFICATION', 'PRODUCT_SEARCH', 'RECOMMENDATION', 'OBJECTION_HANDLING',
    'PRODUCT_SELECTED', 'CHECKOUT', 'PAYMENT_PENDING', 'WON', 'LOST', 'HUMAN_HANDOFF',
  ];
  protected readonly opportunityOptions = ['OPEN', 'WON', 'LOST', 'ABANDONED'];
  protected readonly hasFilters = computed(() => Boolean(this.query() || this.filterSales() ||
    this.filterUnattended() || this.filterChannel() || this.filterStage() || this.filterOpportunity()));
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
      const unattended = params.get('unattended') === '1';
      const sales = params.get('sale') === '1';
      const query = params.get('q') ?? '';
      const channel = this.channelOptions.find(value => value === params.get('channel')) ?? '';
      const stage = this.stageOptions.find(value => value === params.get('stage')) ?? '';
      const opportunity = this.opportunityOptions.find(value => value === params.get('opportunityStatus')) ?? '';
      const filtersChanged = unattended !== this.filterUnattended()
        || sales !== this.filterSales()
        || query !== this.query()
        || channel !== this.filterChannel()
        || stage !== this.filterStage()
        || opportunity !== this.filterOpportunity();
      this.filterUnattended.set(unattended);
      this.filterSales.set(sales);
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
        salesOnly: this.filterSales() || undefined,
        channelType: this.filterChannel() || undefined,
        stage: this.filterStage() || undefined,
        opportunityStatus: this.filterOpportunity() || undefined,
      });
      if (request !== this.listRequest || this.destroyRef.destroyed) return;
      this.conversations.set(data);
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
    afterNextRender(() => this.inboxSearch()?.nativeElement.focus({ preventScroll: true }), {
      injector: this.injector,
    });
  }

  private switchConversation(id: string | null): void {
    const previous = this.openedConversationId();
    if (previous === id) return;
    this.customerProfile.set(null);
    this.scoring.set(null);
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

  private async updateThread(changes: { agentEnabled?: boolean; markedAsSale?: boolean; markedUnattended?: boolean }): Promise<void> {
    const thread = this.selected();
    if (!thread || this.updatingThread()) return;
    this.updatingThread.set(true);
    this.errorMessage.set(null);
    try {
      await this.api.updateConversation(thread.id, changes);
      if (this.openedConversationId() === thread.id) await this.refreshThread(thread.id);
      await this.loadList(true);
      if (this.openedConversationId() === thread.id) this.notice.set('Conversación actualizada.');
    } catch {
      if (this.openedConversationId() === thread.id) {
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
    this.filterSales.set(false);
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
        sale: this.filterSales() ? '1' : null,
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
