import { environment } from '../../../environments/environment';
import { DOCUMENT } from '@angular/common';
import { afterNextRender, ChangeDetectionStrategy, Component, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom, timeout } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DsIconComponent } from '@agopify/ui';

const AGO_HISTORY_KEY = 'agopify.ago.history.v1';
type AgoMessage = { role: 'user' | 'assistant'; text: string };

@Component({
  selector: 'app-marketing-floating-actions',
  imports: [DsIconComponent],
  templateUrl: './marketing-floating-actions.component.html',
  styleUrl: './marketing-floating-actions.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[style.--ago-keyboard-offset.px]': 'keyboardOffset()',
    '[style.--ago-viewport-height.px]': 'viewportHeight()',
  },
})
export class MarketingFloatingActionsComponent {
  readonly advisorSuggestions = [
    { label: 'Ver una venta de ejemplo', icon: 'sparkles', prompt: 'Muéstrame un ejemplo de venta con el Vendedor IA.' },
    { label: 'Crear mi tienda web', icon: 'store', prompt: '¿Cómo puedo crear mi tienda web con Agopify?' },
    { label: 'Automatizar ventas por WhatsApp', icon: 'message', prompt: '¿Cómo puedo automatizar mis ventas por WhatsApp con Agopify?' },
    { label: 'Elegir un plan', icon: 'layers', prompt: '¿Qué plan me conviene para mi negocio?' },
  ] as const;
  readonly consoleUrl = environment.consoleUrl;
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly http = inject(HttpClient);
  private readonly launcher = viewChild<ElementRef<HTMLButtonElement>>('launcher');
  private readonly heading = viewChild<ElementRef<HTMLHeadingElement>>('heading');
  private readonly composer = viewChild<ElementRef<HTMLTextAreaElement>>('composer');
  private readonly content = viewChild<ElementRef<HTMLElement>>('content');
  readonly keyboardOffset = signal(0);
  readonly viewportHeight = signal<number | null>(null);
  readonly showBackToTop = signal(false);
  readonly advisorOpen = signal(false);
  readonly advisorBusy = signal(false);
  readonly advisorDraft = signal('');
  readonly advisorMessages = signal<AgoMessage[]>([]);
  readonly advisorError = signal('');
  readonly advisorActions = signal<Array<{ id: string; label: string; link: string }>>([]);
  readonly whatsappUrl =
    'https://wa.me/51957049957?text=' +
    encodeURIComponent('Hola, quisiera conocer más sobre Agopify. ¿Podemos conversar?');

  constructor() {
    afterNextRender(() => {
      const view = this.document.defaultView;
      if (!view) return;
      try {
        const saved: unknown = JSON.parse(view.sessionStorage.getItem(AGO_HISTORY_KEY) ?? '[]');
        if (Array.isArray(saved)) {
          this.advisorMessages.set(saved.slice(-40).filter((message): message is AgoMessage =>
            (message?.role === 'user' || message?.role === 'assistant') && typeof message.text === 'string'));
        }
      } catch {
        // Ago remains usable when browser storage is unavailable.
      }
      const viewport = view.visualViewport;
      const updateViewport = () => {
        const unzoomed = viewport?.scale === 1;
        this.keyboardOffset.set(unzoomed ? Math.max(0, view.innerHeight - viewport.height - viewport.offsetTop) : 0);
        this.viewportHeight.set(unzoomed ? viewport.height : null);
      };
      const update = () => {
        const hero = this.document.querySelector('.hero');
        this.showBackToTop.set(
          hero ? hero.getBoundingClientRect().bottom < 80 : view.scrollY > view.innerHeight * 0.7,
        );
      };
      update();
      updateViewport();
      viewport?.addEventListener('resize', updateViewport);
      viewport?.addEventListener('scroll', updateViewport);
      view.addEventListener('scroll', update, { passive: true });
      view.addEventListener('resize', update, { passive: true });
      this.destroyRef.onDestroy(() => {
        viewport?.removeEventListener('resize', updateViewport);
        viewport?.removeEventListener('scroll', updateViewport);
        view.removeEventListener('scroll', update);
        view.removeEventListener('resize', update);
      });
    });
  }

  goToTop(): void {
    const view = this.document.defaultView;
    if (!view) return;
    this.document.querySelector<HTMLElement>('main')?.focus({ preventScroll: true });
    view.scrollTo({
      top: 0,
      behavior: view.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }

  toggleAdvisor(restoreFocus = true): void {
    const open = !this.advisorOpen();
    this.advisorOpen.set(open);
    this.document.defaultView?.requestAnimationFrame(() => {
      if (this.advisorOpen() !== open) return;
      if (open) {
        this.heading()?.nativeElement.focus({ preventScroll: true });
        if (this.advisorMessages().length) this.scrollToLatest();
      } else if (restoreFocus) {
        this.launcher()?.nativeElement.focus({ preventScroll: true });
      }
    });
  }

  onComposerKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    void this.askAdvisor();
  }

  onComposerSubmit(event: SubmitEvent): void {
    event.preventDefault();
    void this.askAdvisor();
  }

  startNewConversation(): void {
    if (this.advisorBusy()) return;
    this.advisorMessages.set([]);
    this.advisorActions.set([]);
    this.advisorDraft.set('');
    this.advisorError.set('');
    this.saveHistory();
    this.heading()?.nativeElement.focus({ preventScroll: true });
    const content = this.content()?.nativeElement;
    if (content) content.scrollTop = 0;
  }

  async askAdvisor(question = this.advisorDraft()): Promise<void> {
    const prompt = question.trim();
    if (!prompt || prompt.length > 1000 || this.advisorBusy()) return;
    const stickToLatest = !this.advisorMessages().length || this.isNearLatest();
    this.composer()?.nativeElement.focus({ preventScroll: true });
    this.advisorDraft.set('');
    this.advisorError.set('');
    this.advisorActions.set([]);
    const history = this.advisorMessages().slice(-40).map(({ role, text }) => ({ role, text: text.slice(0, 2000) }));
    this.advisorMessages.update((messages) => [...messages, { role: 'user', text: prompt }]);
    this.advisorBusy.set(true);
    if (stickToLatest) this.scrollToLatest();
    try {
      const reply = await firstValueFrom(this.http.post<{ text: string; actions?: Array<{ id: string; label: string; link: string }> }>(
        `${environment.apiBaseUrl}/console-assistant/public/reply`, { prompt, history },
      ).pipe(timeout(18_000), takeUntilDestroyed(this.destroyRef)));
      const text = reply.text?.trim();
      if (!text) throw new Error('Empty assistant reply');
      this.advisorActions.set((reply.actions ?? []).flatMap((action) => {
        if (action.id === 'plans' && action.link === '/#planes') return [{ ...action, link: '#planes' }];
        if (action.id === 'demo' && action.link === '/#demo') return [{ ...action, link: '#demo' }];
        if (['import', 'integration', 'manual'].includes(action.id) &&
            action.link === '/auth/register?redirect=' + encodeURIComponent('/get-started?ago=' + action.id)) {
          return [{ ...action, link: this.consoleUrl + action.link }];
        }
        if (action.id === 'register' && action.link === '/auth/register') {
          return [{ ...action, link: this.consoleUrl + action.link }];
        }
        return [];
      }));
      const followReply = this.isNearLatest();
      this.advisorMessages.update((messages) => [...messages, { role: 'assistant', text }]);
      this.saveHistory();
      if (followReply) this.scrollToLatest({ showReplyStart: true });
    } catch (error) {
      if (this.destroyRef.destroyed) return;
      this.advisorDraft.set(prompt);
      this.advisorMessages.update((messages) => messages.slice(0, -1));
      this.advisorError.set(error instanceof HttpErrorResponse && error.status === 429
        ? 'Se enviaron varias preguntas seguidas. Espera un momento y vuelve a enviar tu pregunta.'
        : 'Ago no pudo responder. Vuelve a enviar tu pregunta.');
    } finally {
      this.advisorBusy.set(false);
    }
  }

  private saveHistory(): void {
    try {
      const storage = this.document.defaultView?.sessionStorage;
      const messages = this.advisorMessages();
      if (messages.length) storage?.setItem(AGO_HISTORY_KEY, JSON.stringify(messages.slice(-40)));
      else storage?.removeItem(AGO_HISTORY_KEY);
    } catch {
      // Browser storage is optional.
    }
  }

  private isNearLatest(): boolean {
    const content = this.content()?.nativeElement;
    return !content || content.scrollHeight - content.scrollTop - content.clientHeight < 48;
  }

  private scrollToLatest({ showReplyStart = false } = {}): void {
    this.document.defaultView?.requestAnimationFrame(() => {
      const content = this.content()?.nativeElement;
      if (!content) return;

      const reply = showReplyStart ? content.querySelector('.ago-message:last-child') : null;
      const latest = content.scrollHeight - content.clientHeight;
      const replyStart = reply
        ? content.scrollTop + reply.getBoundingClientRect().top - content.getBoundingClientRect().top
        : latest;
      content.scrollTop = Math.min(latest, replyStart);
    });
  }
}
