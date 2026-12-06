import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  input,
  model,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DsButtonComponent, DsIconComponent, type DsIconName } from '@agopify/ui';
import { ChatVoiceButton } from './chat-voice-button';

export type AssistantComposerVariant = 'compact' | 'floating' | 'box';

export type AssistantComposerPlusItem = {
  id: string;
  label: string;
  icon: DsIconName;
  kind?: 'action' | 'toggle';
  hint?: string;
  submenu?: boolean;
  trailingIcon?: DsIconName;
  disabled?: boolean;
  dividerBefore?: boolean;
};

export const ASSISTANT_CHAT_MENU_ITEMS: AssistantComposerPlusItem[] = [
  { id: 'new-chat', label: 'Nueva conversación', icon: 'pencil' },
  { id: 'history', label: 'Conversaciones anteriores', icon: 'history' },
];

@Component({
  selector: 'app-assistant-composer',
  standalone: true,
  imports: [FormsModule, DsButtonComponent, DsIconComponent, ChatVoiceButton],
  templateUrl: './assistant-composer.html',
  styleUrl: './assistant-composer.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'ac-host',
    '[attr.data-variant]': 'variant()',
    '[class.is-docked]': 'docked()',
    '(document:pointerdown)': 'onDocumentPointerDown($event)',
    '(document:keydown.escape)': 'onDocumentEscape($event)',
  },
})
export class AssistantComposer {
  readonly variant = input<AssistantComposerVariant>('box');
  readonly value = model('');
  readonly placeholder = input('Pregúntale a Ago');
  readonly animatedHints = input<readonly [string, string] | null>(null);
  readonly ariaLabel = input('Asistente');
  readonly inputId = input('assistant-composer-input');
  readonly disabled = input(false);
  readonly busy = input(false);
  readonly dictating = input(false);
  readonly dictationSupported = input(true);
  readonly dictationError = input<string | null>(null);
  readonly plusOpen = input(false);
  readonly plusItems = input<AssistantComposerPlusItem[]>([]);
  readonly generateApps = input(false);
  readonly showRecents = input(false);
  readonly plusMenuUp = input(false);
  readonly maxlength = input<number | null>(null);
  readonly active = input(false);
  /** Compact float fades when the dock panel is open. */
  readonly docked = input(false);
  /** Compact-only: show the dock open/close control after mic/send. */
  readonly showDockToggle = input(false);
  readonly dockOpen = input(false);

  readonly submitted = output<string>();
  readonly dockToggle = output<void>();
  readonly plusToggle = output<Event>();
  readonly plusDismissed = output<void>();
  readonly plusAction = output<string>();
  readonly generateAppsToggle = output<void>();
  readonly dictationStart = output<void>();
  readonly dictationCancel = output<void>();
  readonly dictationConfirm = output<void>();
  readonly voiceRequested = output<void>();
  readonly recentsClick = output<void>();
  readonly focused = output<void>();
  readonly blurred = output<void>();
  readonly activated = output<void>();
  readonly enter = output<KeyboardEvent>();

  private readonly inputRef = viewChild<ElementRef<HTMLTextAreaElement>>('composerInput');
  private readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('textFile');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
  readonly fileError = signal<string | null>(null);
  readonly readingFile = signal(false);
  readonly inputFocusedByPointer = signal(false);

  onDocumentPointerDown(event: PointerEvent): void {
    if (!this.plusOpen()) return;
    const target = event.target;
    const plus = this.host.nativeElement.querySelector('.ac__plus');
    if (target instanceof Node && plus?.contains(target)) return;
    this.plusDismissed.emit();
  }

  onDocumentEscape(event: Event): void {
    if (!this.plusOpen()) return;
    event.preventDefault();
    this.plusDismissed.emit();
    this.host.nativeElement.querySelector<HTMLButtonElement>('.ac__plus > button')?.focus();
  }

  readonly canSend = computed(
    () => this.value().trim().length > 0 && !this.busy() && !this.dictating() && !this.disabled() && !this.readingFile(),
  );

  focus(): void {
    queueMicrotask(() => this.inputRef()?.nativeElement.focus({ preventScroll: true }));
  }

  onSubmit(event?: Event): void {
    event?.preventDefault();
    const text = this.value().trim();
    if (!this.canSend()) return;
    this.submitted.emit(text);
  }

  onEnter(event: Event): void {
    const keyboard = event as KeyboardEvent;
    if (keyboard.shiftKey) return;
    keyboard.preventDefault();
    this.enter.emit(keyboard);
    this.onSubmit();
  }

  onPlus(item: AssistantComposerPlusItem): void {
    if (item.disabled) return;
    if (item.id === 'add-text-file') {
      this.fileError.set(null);
      this.plusDismissed.emit();
      this.inputRef()?.nativeElement.focus();
      this.fileInput()?.nativeElement.click();
      return;
    }
    if (item.id === 'mention') {
      this.value.update((v) => (v.includes('@') ? v : `${v}@`.trimStart()));
      return;
    }
    if (item.id === 'skills') {
      this.value.update((v) => (v.includes('/') ? v : `${v}/`.trimStart()));
      return;
    }
    this.plusAction.emit(item.id);
  }

  async addTextFile(input: HTMLInputElement): Promise<void> {
    const file = input.files?.item(0);
    input.value = '';
    if (!file || this.readingFile()) return;
    if (!/\.(txt|csv|md)$/i.test(file.name)) {
      this.fileError.set('Elige un archivo TXT, CSV o Markdown.');
      return;
    }
    const limit = this.maxlength() ?? 4000;
    const limitError = `El archivo y tu mensaje deben sumar como máximo ${limit} caracteres.`;
    if (file.size > limit * 4) {
      this.fileError.set(limitError);
      return;
    }
    this.readingFile.set(true);
    try {
      const content = (await file.text()).trim();
      if (this.destroyRef.destroyed) return;
      if (!content) {
        this.fileError.set('El archivo está vacío.');
        return;
      }
      const draft = this.value().trimEnd();
      const message = [draft, content].filter(Boolean).join('\n\n');
      if (message.length > limit) {
        this.fileError.set(limitError);
        return;
      }
      this.value.set(message);
    } catch {
      if (!this.destroyRef.destroyed) this.fileError.set('No se pudo leer el archivo. Inténtalo de nuevo.');
    } finally {
      if (!this.destroyRef.destroyed) this.readingFile.set(false);
    }
  }
}
