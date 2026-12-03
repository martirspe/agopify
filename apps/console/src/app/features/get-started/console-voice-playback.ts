export function supportsVoicePlayback(): boolean {
  return typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined';
}

export class ConsoleVoicePlayback {
  private current: SpeechSynthesisUtterance | null = null;

  speak(text: string): void {
    if (!supportsVoicePlayback() || !text.trim()) return;
    this.stop();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'es-PE';
    utterance.onend = utterance.onerror = () => {
      if (this.current === utterance) this.current = null;
    };
    this.current = utterance;
    try {
      speechSynthesis.speak(utterance);
    } catch {
      this.current = null;
    }
  }

  stop(): void {
    if (!this.current) return;
    this.current = null;
    speechSynthesis.cancel();
  }
}
