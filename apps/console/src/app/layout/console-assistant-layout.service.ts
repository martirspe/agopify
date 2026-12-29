import { DestroyRef, Injectable, TemplateRef, computed, inject, signal } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { PRIMARY_OUTLET, Router } from '@angular/router';
import { ConsoleAssistantApiService } from '../core/api/console-assistant-api.service';
import type {
  AssistantConversation,
  AssistantPanelMessage,
  AssistantPanelMode,
} from '../features/get-started/home-assistant.panel';
import { ASSISTANT_CHAT_MENU_ITEMS, type AssistantComposerPlusItem } from '../features/get-started/assistant-composer';
import { ConsoleDictationSession } from '../features/get-started/console-dictation';
import { ConsoleVoicePlayback } from '../features/get-started/console-voice-playback';

const ASSISTANT_MODULES = new Set(['products', 'store', 'seller', 'channels', 'orders', 'integrations', 'billing', 'settings', 'marketing']);

/**
 * Global console assistant host: floating composer + dock/full
 * panel live in the shell so they persist across every `/*` view.
 */
@Injectable({ providedIn: 'root' })
export class ConsoleAssistantLayoutService {
  private readonly assistantApi = inject(ConsoleAssistantApiService);
  private readonly router = inject(Router);
  private readonly dictation = new ConsoleDictationSession();
  private messageSeq = 0;
  private openHistoryRequest: (() => void) | null = null;
  private requestVersion = 0;
  private readonly voicePlayback = new ConsoleVoicePlayback();
  private readonly contextMedia = inject(DOCUMENT).defaultView?.matchMedia?.('(width < 75rem)');
  private readonly contextState = signal<{ content: TemplateRef<unknown>; onClose: (restoreFocus: boolean) => void } | null>(null);

  readonly context = this.contextState.asReadonly();
  readonly contextSheet = signal(this.contextMedia?.matches ?? false);
  readonly open = signal(false);
  readonly mode = signal<AssistantPanelMode>('dock');
  readonly title = signal('Ago');
  readonly messages = signal<AssistantPanelMessage[]>([]);
  readonly drafting = signal(false);
  readonly prompt = signal('');
  readonly plusOpen = signal(false);
  readonly generateApps = signal(false);
  readonly voiceRequested = signal(false);

  readonly dictating = this.dictation.active;
  readonly dictationSupported = this.dictation.supported;
  readonly dictationError = this.dictation.error;
  readonly promptLimit = 4000;

  /** True while the assistant sidebar sheet is open beside the main frame. */
  readonly dockOpen = computed(() => this.open() && this.mode() === 'dock');
  readonly fullOpen = computed(() => this.open() && this.mode() === 'full');

  readonly plusItems: AssistantComposerPlusItem[] = [
    { id: 'add-text-file', label: 'Agregar texto de un archivo', icon: 'fileText' },
    ...ASSISTANT_CHAT_MENU_ITEMS,
  ];

  constructor() {
    const update = (event: MediaQueryListEvent) => this.contextSheet.set(event.matches);
    this.contextMedia?.addEventListener('change', update);
    inject(DestroyRef).onDestroy(() => this.contextMedia?.removeEventListener('change', update));
  }

  openContext(content: TemplateRef<unknown>, onClose: (restoreFocus: boolean) => void): void {
    this.closeContext(false);
    this.contextState.set({ content, onClose });
  }

  closeContext(restoreFocus = true): void {
    const active = this.contextState();
    this.contextState.set(null);
    active?.onClose(restoreFocus);
  }

  registerHistoryOpener(opener: (() => void) | null): void {
    this.openHistoryRequest = opener;
  }

  openPanel(mode: AssistantPanelMode = 'dock'): void {
    this.mode.set(mode);
    this.open.set(true);
  }

  toggleDock(): void {
    if (this.open()) {
      this.close();
      return;
    }
    this.openPanel('dock');
  }

  close(): void {
    if (this.dictating()) this.cancelDictation();
    this.voicePlayback.stop();
    this.voiceRequested.set(false);
    this.requestVersion++;
    this.open.set(false);
    this.drafting.set(false);
    this.plusOpen.set(false);
    this.mode.set('dock');
  }

  setMode(mode: AssistantPanelMode): void {
    this.mode.set(mode);
  }

  resetChat(): void {
    this.voicePlayback.stop();
    this.requestVersion++;
    this.messages.set([]);
    this.drafting.set(false);
    this.title.set('Ago');
  }

  restoreConversation(conversation: AssistantConversation): void {
    this.voicePlayback.stop();
    this.requestVersion++;
    this.drafting.set(false);
    this.title.set(conversation.title || 'Ago');
    this.messages.set(conversation.messages.map((m) => ({ ...m })));
  }

  openWith(text: string, mode: AssistantPanelMode = 'dock'): void {
    const next = text.trim();
    if (!next) return;
    this.requestVersion++;
    this.open.set(true);
    this.mode.set(mode);
    this.title.set(next.slice(0, 72));
    this.messages.set([]);
    this.prompt.set('');
    this.plusOpen.set(false);
    this.appendUserAndReply(next);
  }

  openRecentConversations(): void {
    this.plusOpen.set(false);
    this.openPanel('full');
    queueMicrotask(() => this.openHistoryRequest?.());
  }

  onComposerSubmitted(text: string): void {
    const next = text.trim();
    if (!next) return;
    this.prompt.set('');
    this.plusOpen.set(false);
    if (!this.open()) {
      this.openWith(next, 'dock');
      return;
    }
    this.appendUserAndReply(next);
  }

  onPanelSent(text: string): void {
    this.appendUserAndReply(text);
  }

  onVoiceSubmitted(text: string): void {
    if (!this.open() || this.drafting() || !text.trim()) return;
    this.appendUserAndReply(text.trim(), true);
  }

  openVoice(): void {
    if (this.drafting()) return;
    this.plusOpen.set(false);
    if (!this.open()) this.openPanel();
    this.voiceRequested.set(true);
  }

  onPlus(id: string): void {
    this.plusOpen.set(false);
    switch (id) {
      case 'new-chat':
        this.resetChat();
        this.openPanel('full');
        break;
      case 'history':
        this.openRecentConversations();
        break;
      default:
        break;
    }
  }

  togglePlus(event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();
    this.plusOpen.update((open) => !open);
  }

  toggleGenerateApps(): void {
    this.generateApps.update((value) => !value);
  }

  startDictation(): void {
    if (this.dictating() || this.drafting()) return;
    this.plusOpen.set(false);
    this.dictation.start({
      getText: () => this.prompt(),
      setText: (value) => this.prompt.set(value.slice(0, this.promptLimit)),
    });
  }

  cancelDictation(): void {
    this.dictation.cancel();
  }

  confirmDictation(): void {
    this.dictation.confirm();
  }

  destroy(): void {
    this.dictation.destroy();
  }

  private appendUserAndReply(text: string, speakReply = false): void {
    if (this.drafting()) return;
    const user: AssistantPanelMessage = {
      id: `u-${++this.messageSeq}`,
      role: 'user',
      text,
    };
    this.messages.update((messages) => [...messages, user]);
    this.drafting.set(true);
    void this.requestReply(text, this.requestVersion, speakReply);
  }

  private async requestReply(text: string, version: number, speakReply: boolean): Promise<void> {
    try {
      const history = this.messages().slice(0, -1).slice(-8).map(({ role, text }) => ({ role, text: text.slice(0, 2000) }));
      const route = this.router.parseUrl(this.router.url).root.children[PRIMARY_OUTLET];
      const module = route?.segments[0]?.path;
      const reply = await this.assistantApi.reply(text, history, module && ASSISTANT_MODULES.has(module) ? module : undefined);
      if (version !== this.requestVersion) return;
      this.messages.update((messages) => [...messages, { id: `a-${++this.messageSeq}`, role: 'assistant', text: reply.text, status: reply.status, bullets: reply.bullets, actions: reply.actions }]);
      if (speakReply) this.voicePlayback.speak(reply.text);
    } catch {
      if (version !== this.requestVersion) return;
      this.messages.update((messages) => [...messages, { id: `a-${++this.messageSeq}`, role: 'assistant', status: 'No pudimos conectar con el asistente', text: 'Revisa tu conexión e inténtalo de nuevo. Tu mensaje no se perdió.' }]);
    } finally {
      if (version === this.requestVersion) this.drafting.set(false);
    }
  }

}
