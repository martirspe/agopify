import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  model,
  output,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DsIconComponent, type DsIconName } from '@agopify/ui';

export type AssistantComposerVariant = 'compact' | 'box';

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
  imports: [FormsModule, DsIconComponent],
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
  readonly placeholder = input('Trabaja con tu asistente');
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
  readonly recentsClick = output<void>();
  readonly focused = output<void>();
  readonly blurred = output<void>();
  readonly activated = output<void>();
  readonly enter = output<KeyboardEvent>();

  private readonly inputRef = viewChild<ElementRef<HTMLTextAreaElement>>('composerInput');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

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
    () => this.value().trim().length > 0 && !this.busy() && !this.dictating() && !this.disabled(),
  );

  focus(): void {
    queueMicrotask(() => this.inputRef()?.nativeElement.focus());
  }

  onSubmit(event?: Event): void {
    event?.preventDefault();
    const text = this.value().trim();
    if (!text || this.busy() || this.disabled() || this.dictating()) return;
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
}
