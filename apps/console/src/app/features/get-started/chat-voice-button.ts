import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { DsButtonComponent, DsIconComponent, DsModalDirective } from '@agopify/ui';
import { ConsoleDictationSession } from './console-dictation';
import { supportsVoicePlayback } from './console-voice-playback';

@Component({
  selector: 'app-chat-voice-button',
  imports: [DsButtonComponent, DsIconComponent, DsModalDirective],
  templateUrl: './chat-voice-button.html',
  styleUrl: './chat-voice-button.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatVoiceButton {
  readonly disabled = input(false);
  readonly maxLength = input(4000);
  readonly spoken = output<string>();

  private readonly dictation = new ConsoleDictationSession();
  protected readonly open = signal(false);
  protected readonly expanded = signal(false);
  protected readonly transcript = signal('');
  protected readonly active = this.dictation.active;
  protected readonly error = this.dictation.error;
  protected readonly supported = computed(() => this.dictation.supported() && supportsVoicePlayback());

  constructor() {
    inject(DestroyRef).onDestroy(() => this.dictation.destroy());
  }

  protected start(): void {
    if (!this.supported() || this.disabled() || this.open()) return;
    this.transcript.set('');
    this.expanded.set(false);
    this.open.set(true);
    this.toggleMicrophone();
  }

  protected toggleMicrophone(): void {
    if (this.active()) {
      this.dictation.confirm();
    } else if (!this.disabled()) {
      this.dictation.start({
        getText: () => this.transcript(),
        setText: (text) => this.transcript.set(text.slice(0, this.maxLength())),
      });
    }
  }

  protected toggleExpanded(): void {
    this.expanded.update(value => !value);
  }

  protected cancel(): void {
    this.dictation.cancel();
    this.open.set(false);
  }

  protected confirm(): void {
    const text = this.transcript().trim();
    if (!text || this.disabled() || this.error()) return;
    this.dictation.confirm();
    this.open.set(false);
    this.spoken.emit(text);
  }
}
