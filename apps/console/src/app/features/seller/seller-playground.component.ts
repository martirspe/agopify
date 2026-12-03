import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  afterNextRender,
  afterRenderEffect,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { DOCUMENT, DatePipe, NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { DsBannerComponent, DsButtonComponent, DsChoiceCardComponent, DsDisclosureComponent, DsIconComponent, DsModalDirective } from '@agopify/ui';
import {
  AgentsApiService,
  AgentToolTrace,
  PlaygroundMessageDto,
  PlaygroundSessionDto,
} from '../../core/api/agents-api.service';
import { ChatComposerInputDirective } from '../../shared/chat-composer-input.directive';
import { ChatVoiceButton } from '../get-started/chat-voice-button';
import { ConsoleVoicePlayback } from '../get-started/console-voice-playback';

@Component({
  selector: 'app-seller-playground',
  standalone: true,
  imports: [DatePipe, NgTemplateOutlet, ChatComposerInputDirective, ChatVoiceButton, DsBannerComponent, DsButtonComponent, DsChoiceCardComponent, DsDisclosureComponent, DsIconComponent, DsModalDirective],
  templateUrl: './seller-playground.component.html',
  styleUrl: './seller-playground.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SellerPlaygroundComponent implements OnInit {
  private readonly api = inject(AgentsApiService);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly voicePlayback = new ConsoleVoicePlayback();

  readonly agentId = input<string | null>(null);
  readonly agentName = input('tu agente');
  readonly closed = output<void>();

  readonly loading = signal(true);
  readonly sending = signal(false);
  readonly resetting = signal(false);
  readonly pendingText = signal('');
  readonly failedText = signal('');
  readonly error = signal<string | null>(null);
  readonly session = signal<PlaygroundSessionDto | null>(null);
  readonly draft = signal('');
  readonly lastTools = signal<AgentToolTrace[]>([]);
  readonly viewportHeight = signal<number | null>(null);
  readonly viewportTop = signal<number | null>(null);
  private readonly scrollport = viewChild<ElementRef<HTMLElement>>('scrollport');
  private readonly dialogTitle = viewChild<ElementRef<HTMLHeadingElement>>('dialogTitle');
  private readonly composer = viewChild<ElementRef<HTMLTextAreaElement>>('composer');
  private readonly latestMessage = viewChild<ElementRef<HTMLElement>>('latestMessage');
  private followReply = true;

  constructor() {
    this.destroyRef.onDestroy(() => this.voicePlayback.stop());
    afterNextRender(() => {
      const viewport = this.document.defaultView?.visualViewport;
      if (!viewport) return;
      const updateViewport = () => {
        this.viewportHeight.set(viewport.scale === 1 ? viewport.height : null);
        this.viewportTop.set(viewport.scale === 1 ? viewport.offsetTop : null);
      };
      updateViewport();
      viewport.addEventListener('resize', updateViewport);
      viewport.addEventListener('scroll', updateViewport);
      this.destroyRef.onDestroy(() => {
        viewport.removeEventListener('resize', updateViewport);
        viewport.removeEventListener('scroll', updateViewport);
      });
    });
    afterRenderEffect({
      earlyRead: () => {
        const pending = this.pendingText();
        const latest = this.latestMessage()?.nativeElement;
        const scrollport = this.scrollport()?.nativeElement;
        const lastAuthor = this.messages().at(-1)?.authorType;
        if (!scrollport) return;
        if (!latest) return { scrollport, top: 0 };
        if (!pending && !this.followReply) return;
        const bounds = scrollport.getBoundingClientRect();
        const message = (pending ? latest : latest.closest('.playground__message') ?? latest).getBoundingClientRect();
        const scrollPadding = this.document.defaultView?.getComputedStyle(scrollport).scrollPaddingBlockEnd;
        const bottomOffset = message.bottom - bounds.bottom + (Number.parseFloat(scrollPadding ?? '') || 0);
        const offset = pending || lastAuthor === 'BUYER'
          ? bottomOffset
          : Math.min(bottomOffset, message.top - bounds.top);
        return { scrollport, top: Math.max(0, scrollport.scrollTop + offset) };
      },
      write: (position) => {
        const target = position();
        if (target) target.scrollport.scrollTop = target.top;
      },
    });
  }

  readonly messages = computed(() => this.session()?.messages ?? []);
  readonly canCompose = computed(
    () => Boolean(this.session()) && !this.loading() && !this.sending(),
  );

  readonly suggestions = [
    { label: 'Recomendación', text: 'Busco un regalo, ¿qué me recomiendas?', icon: 'sparkles' },
    { label: 'Opciones de entrega', text: '¿Cómo funciona la entrega?', icon: 'truck' },
    { label: 'Objeción de precio', text: 'Me parece un poco caro', icon: 'wallet' },
    { label: 'Atención humana', text: 'Quiero hablar con una persona', icon: 'users' },
  ] as const;

  readonly toolStatus = { ok: 'Completado', error: 'Con error', skipped: 'Omitido' };

  async ngOnInit(): Promise<void> {
    await this.loadSession();
  }

  async loadSession(): Promise<void> {
    this.followReply = true;
    this.loading.set(true);
    this.error.set(null);
    try {
      const session = await this.api.getPlaygroundSession();
      this.session.set(session);
      const lastAgent = [...session.messages]
        .reverse()
        .find((message) => message.authorType === 'SALES_AGENT');
      this.lastTools.set(this.asToolTraces(lastAgent?.toolTraces));
    } catch (error) {
      this.session.set(null);
      this.error.set(this.describeError(error, 'Vuelve a intentar para cargar la conversación.'));
    } finally {
      this.loading.set(false);
    }
  }

  close(): void {
    this.closed.emit();
  }

  closeOnBackdrop(event: MouseEvent): void {
    if (event.target === event.currentTarget) this.close();
  }

  async reset(): Promise<void> {
    const session = this.session();
    if (!session || this.sending()) return;
    this.voicePlayback.stop();
    this.focusAfterAction();
    this.resetting.set(true);
    this.failedText.set('');
    this.sending.set(true);
    this.error.set(null);
    try {
      this.session.set(await this.api.resetPlaygroundSession(session.id));
      this.lastTools.set([]);
      this.draft.set('');
    } catch (error) {
      this.error.set(this.describeError(error, 'No se pudo reiniciar la prueba.'));
    } finally {
      this.resetting.set(false);
      this.sending.set(false);
    }
  }

  onDraft(value: string): void {
    this.draft.set(value);
  }

  onComposerKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
    if (this.document.defaultView?.matchMedia?.('(pointer: coarse)').matches) return;
    event.preventDefault();
    void this.send();
  }

  onThreadScroll(): void {
    const scrollport = this.scrollport()?.nativeElement;
    const latest = this.latestMessage()?.nativeElement;
    if (!this.pendingText() || !scrollport || !latest) return;
    const viewport = scrollport.getBoundingClientRect();
    const message = latest.getBoundingClientRect();
    this.followReply = message.bottom <= viewport.bottom + 24 && message.bottom >= viewport.top;
  }

  async send(rawText?: string, speakReply = false): Promise<void> {
    const session = this.session();
    const text = (rawText ?? this.draft()).trim();
    if (!session || !text || this.sending() || this.loading()) return;

    this.focusAfterAction();
    this.followReply = true;
    this.pendingText.set(text);
    this.failedText.set('');
    if (!speakReply && (rawText === undefined || this.draft().trim() === text)) this.draft.set('');
    this.sending.set(true);
    this.error.set(null);
    try {
      const result = await this.api.sendPlaygroundMessage(
        session.id,
        text,
        this.agentId() ?? undefined,
      );
      if (result?.session) {
        this.session.set(result.session);
      }
      this.lastTools.set(this.asToolTraces(result?.lastAgentReply?.tools));
      if (speakReply && !this.destroyRef.destroyed && result?.lastAgentReply) {
        this.voicePlayback.speak(result.lastAgentReply.replyText);
      }
    } catch (error) {
      this.failedText.set(text);
      if (!this.draft().trim()) this.draft.set(text);
      this.error.set(
        this.describeError(
          error,
          'No se pudo enviar. Revisa tu conexión e inténtalo otra vez.',
        ),
      );
    } finally {
      this.pendingText.set('');
      this.sending.set(false);
    }
  }

  isBuyer(message: PlaygroundMessageDto): boolean {
    return message.authorType === 'BUYER';
  }

  messageAuthor(message: PlaygroundMessageDto): string {
    if (this.isBuyer(message)) return 'Tú · Comprador';
    if (message.authorType === 'HUMAN_OPERATOR') return 'Equipo';
    if (message.authorType === 'SYSTEM') return 'Sistema';
    return this.agentName();
  }

  /** The reply carried a (simulated) payment link, shown to the buyer as a button. */
  hasPaymentButton(message: PlaygroundMessageDto): boolean {
    return this.asToolTraces(message.toolTraces).some(
      (tool) => tool.name === 'create_payment_link' && typeof tool.data?.['checkoutUrl'] === 'string',
    );
  }

  toolLabel(name: string): string {
    switch (name) {
      case 'search_catalog':
      case 'search_products':
        return 'Catálogo';
      case 'get_product_availability':
        return 'Precio / stock';
      case 'lookup_faq':
        return 'Pregunta frecuente';
      case 'create_order':
        return 'Pedido (prueba)';
      case 'create_payment_link':
        return 'Link de pago (prueba)';
      case 'quote_shipping':
        return 'Envío';
      case 'send_product_image':
        return 'Foto de producto';
      case 'escalate':
        return 'Derivó a asesor';
      default:
        return 'Consulta del agente';
    }
  }

  /** Product photos the agent would send on WhatsApp after the text. */
  messageImages(message: PlaygroundMessageDto): Array<{
    url: string;
    caption: string;
  }> {
    return this.asToolTraces(message.toolTraces).flatMap((tool) => {
      if (tool.name !== 'send_product_image') return [];
      const url = tool.data?.['imageUrl'];
      if (typeof url !== 'string' || !url) return [];
      const caption =
        typeof tool.data?.['caption'] === 'string'
          ? tool.data['caption']
          : tool.summary;
      return [{ url, caption }];
    });
  }

  paymentFooter(message: PlaygroundMessageDto): string | null {
    if (!this.hasPaymentButton(message)) return null;
    const dry = this.asToolTraces(message.toolTraces).some(
      (tool) =>
        (tool.name === 'create_order' || tool.name === 'create_payment_link') &&
        tool.data?.['dryRun'] === true,
    );
    return dry ? 'Pedido de prueba · no se cobra' : null;
  }

  private focusAfterAction(): void {
    const composer = this.composer()?.nativeElement;
    if (this.document.activeElement === composer) return;
    const coarsePointer = this.document.defaultView?.matchMedia?.('(pointer: coarse)').matches;
    const target = coarsePointer ? this.dialogTitle()?.nativeElement : composer;
    target?.focus({ preventScroll: true });
  }

  private describeError(error: unknown, fallback: string): string {
    if (!(error instanceof HttpErrorResponse)) return fallback;
    if (error.status === 0) return 'Se perdió la conexión. Inténtalo de nuevo.';
    if (error.status === 401) return 'Tu sesión expiró. Vuelve a iniciar sesión.';
    if (error.status === 404) return 'La sesión de prueba ya no está disponible.';
    if (error.status === 429) return 'Demasiados mensajes seguidos. Espera un momento.';
    if (error.status >= 500) return 'El servidor no pudo responder. Inténtalo otra vez.';
    const body = error.error;
    if (body && typeof body === 'object' && 'message' in body) {
      const message = (body as { message?: unknown }).message;
      if (typeof message === 'string' && message.trim()) return message;
      if (Array.isArray(message) && message.length) return String(message[0]);
    }
    return fallback;
  }

  private asToolTraces(value: unknown): AgentToolTrace[] {
    if (!Array.isArray(value)) return [];
    return value.filter(
      (item): item is AgentToolTrace =>
        typeof item === 'object' &&
        item !== null &&
        'name' in item &&
        'summary' in item,
    );
  }
}
