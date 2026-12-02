import { Injectable, computed, inject, signal } from '@angular/core';
import { PRIMARY_OUTLET, Router } from '@angular/router';
import { ConsoleAssistantApiService } from '../core/api/console-assistant-api.service';
import type {
  AssistantConversation,
  AssistantPanelMessage,
  AssistantPanelMode,
} from '../features/get-started/home-assistant.panel';
import { ASSISTANT_CHAT_MENU_ITEMS } from '../features/get-started/assistant-composer';
import { ConsoleDictationSession } from '../features/get-started/console-dictation';

const ASSISTANT_MODULES = new Set(['products', 'store', 'seller', 'channels', 'orders', 'integrations', 'billing', 'settings']);

/**
 * Global console assistant host (Sidekick-style): floating composer + dock/full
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

  readonly open = signal(false);
  readonly mode = signal<AssistantPanelMode>('dock');
  readonly title = signal('Trabaja con tu asistente');
  readonly messages = signal<AssistantPanelMessage[]>([]);
  readonly drafting = signal(false);
  readonly prompt = signal('');
  readonly composerActive = signal(false);
  readonly plusOpen = signal(false);
  readonly generateApps = signal(false);

  readonly dictating = this.dictation.active;
  readonly dictationSupported = this.dictation.supported;
  readonly dictationError = this.dictation.error;

  /** True while the assistant sidebar sheet is open beside the main frame. */
  readonly dockOpen = computed(() => this.open() && this.mode() === 'dock');
  readonly fullOpen = computed(() => this.open() && this.mode() === 'full');

  readonly plusItems = ASSISTANT_CHAT_MENU_ITEMS;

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
    this.requestVersion++;
    this.messages.set([]);
    this.drafting.set(false);
    this.title.set('Trabaja con tu asistente');
  }

  restoreConversation(conversation: AssistantConversation): void {
    this.requestVersion++;
    this.drafting.set(false);
    this.title.set(conversation.title || 'Trabaja con tu asistente');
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
    this.composerActive.set(true);
    this.plusOpen.update((open) => !open);
  }

  toggleGenerateApps(): void {
    this.generateApps.update((value) => !value);
  }

  startDictation(): void {
    if (this.dictating() || this.drafting()) return;
    this.plusOpen.set(false);
    this.composerActive.set(true);
    this.dictation.start({
      getText: () => this.prompt(),
      setText: (value) => this.prompt.set(value),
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

  private appendUserAndReply(text: string): void {
    if (this.drafting()) return;
    const user: AssistantPanelMessage = {
      id: `u-${++this.messageSeq}`,
      role: 'user',
      text,
    };
    this.messages.update((messages) => [...messages, user]);
    this.drafting.set(true);
    void this.requestReply(text, this.requestVersion);
  }

  private async requestReply(text: string, version: number): Promise<void> {
    try {
      const history = this.messages().slice(0, -1).slice(-8).map(({ role, text }) => ({ role, text: text.slice(0, 2000) }));
      const route = this.router.parseUrl(this.router.url).root.children[PRIMARY_OUTLET];
      const module = route?.segments[0]?.path;
      const reply = await this.assistantApi.reply(text, history, module && ASSISTANT_MODULES.has(module) ? module : undefined);
      if (version !== this.requestVersion) return;
      this.messages.update((messages) => [...messages, { id: `a-${++this.messageSeq}`, role: 'assistant', text: reply.text, status: reply.status, bullets: reply.bullets, actions: reply.actions }]);
    } catch {
      if (version !== this.requestVersion) return;
      this.messages.update((messages) => [...messages, { id: `a-${++this.messageSeq}`, role: 'assistant', status: 'No pudimos conectar con el asistente', text: 'Revisa tu conexión e inténtalo de nuevo. Tu mensaje no se perdió.' }]);
    } finally {
      if (version === this.requestVersion) this.drafting.set(false);
    }
  }

}
