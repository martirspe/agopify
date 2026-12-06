import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { DsButtonComponent, DsIconComponent } from '@agopify/ui';
import { ConsoleDictationSession } from './console-dictation';
import { supportsVoicePlayback } from './console-voice-playback';

@Component({
  selector: 'app-chat-voice-button',
  imports: [DsButtonComponent, DsIconComponent],
  templateUrl: './chat-voice-button.html',
  styleUrl: './chat-voice-button.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.voice-in-panel]': 'controlsOnly()' },
})
export class ChatVoiceButton {
  readonly disabled = input(false);
  readonly maxLength = input(4000);
  readonly launcherOnly = input(false);
  readonly controlsOnly = input(false);
  readonly autoStart = input(false);
  readonly requested = output<void>();
  readonly finished = output<void>();
  readonly spoken = output<string>();

  private readonly dictation = new ConsoleDictationSession();
  readonly open = signal(false);
  protected readonly transcript = signal('');
  protected readonly active = this.dictation.active;
  protected readonly error = this.dictation.error;
  protected readonly supported = computed(() => this.dictation.supported() && supportsVoicePlayback());

  constructor() {
    inject(DestroyRef).onDestroy(() => this.dictation.destroy());
    effect(() => {
      if (this.autoStart()) untracked(() => this.start());
    });
  }

  start(): void {
    if (!this.supported() || this.disabled() || this.open()) return;
    if (this.launcherOnly()) {
      this.requested.emit();
      return;
    }
    this.transcript.set('');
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

  cancel(event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();
    this.dictation.cancel();
    this.open.set(false);
    this.finished.emit();
  }

  protected confirm(): void {
    const text = this.transcript().trim();
    if (!text || this.disabled() || this.error()) return;
    this.dictation.confirm();
    this.open.set(false);
    this.finished.emit();
    this.spoken.emit(text);
  }
}
