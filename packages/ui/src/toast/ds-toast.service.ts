import { DestroyRef, Injectable, inject, signal, type TemplateRef } from '@angular/core';

export type DsToastTone = 'success' | 'info' | 'warning' | 'error';

interface Toast {
  id: number;
  tone: DsToastTone;
  message: string;
  detail?: string;
  action?: TemplateRef<unknown>;
}

type PauseReason = 'pointer' | 'focus';

interface ToastTimer {
  remaining: number;
  startedAt: number;
  pauses: Set<PauseReason>;
  timeout?: ReturnType<typeof setTimeout>;
}

@Injectable({ providedIn: 'root' })
export class DsToastService {
  private readonly destroyRef = inject(DestroyRef);
  private readonly current = signal<Toast[]>([]);
  private readonly polite = signal('');
  private readonly urgent = signal('');
  private readonly timers = new Map<number, ToastTimer>();
  private readonly pending: Toast[] = [];
  private nextId = 0;
  readonly toasts = this.current.asReadonly();
  readonly politeAnnouncement = this.polite.asReadonly();
  readonly errorAnnouncement = this.urgent.asReadonly();

  constructor() {
    this.destroyRef.onDestroy(() => this.clear());
  }

  success(message: string, detail?: string): void {
    this.show('success', message, detail);
  }

  show(tone: DsToastTone, message: string, detail?: string, action?: TemplateRef<unknown>): number | undefined {
    if (this.destroyRef.destroyed || !message.trim()) return;
    const matches = (toast: Toast) =>
      toast.tone === tone && toast.message === message && toast.detail === detail && toast.action === action;
    if (this.current().some(matches) || this.pending.some(matches)) return;

    const toast = { id: ++this.nextId, tone, message, detail, action };
    if (this.current().length < 4) {
      this.display(toast);
    } else {
      this.pending.push(toast);
    }
    return toast.id;
  }

  setPaused(id: number, reason: PauseReason, paused: boolean): void {
    const timer = this.timers.get(id);
    if (!timer || timer.pauses.has(reason) === paused) return;
    if (paused) {
      if (timer.pauses.size === 0) {
        clearTimeout(timer.timeout);
        timer.remaining = Math.max(0, timer.remaining - (Date.now() - timer.startedAt));
      }
      timer.pauses.add(reason);
    } else {
      timer.pauses.delete(reason);
      if (timer.pauses.size === 0) this.startTimer(id, timer);
    }
  }

  dismiss(id: number): void {
    clearTimeout(this.timers.get(id)?.timeout);
    this.timers.delete(id);
    const toast = this.current().find(item => item.id === id);
    if (!toast) {
      const index = this.pending.findIndex(item => item.id === id);
      if (index >= 0) this.pending.splice(index, 1);
      return;
    }
    this.current.update(toasts => toasts.filter(item => item.id !== id));
    const announcement = toast.tone === 'error' ? this.urgent : this.polite;
    if (announcement() === (toast.detail ? `${toast.message} ${toast.detail}` : toast.message)) {
      announcement.set('');
    }
    const next = this.pending.shift();
    if (next) this.display(next);
  }

  clear(): void {
    for (const timer of this.timers.values()) clearTimeout(timer.timeout);
    this.timers.clear();
    this.pending.length = 0;
    this.current.set([]);
    this.polite.set('');
    this.urgent.set('');
  }

  private display(toast: Toast): void {
    const { id, tone, message, detail, action } = toast;
    this.current.update(toasts => [toast, ...toasts]);
    const announcement = tone === 'error' ? this.urgent : this.polite;
    announcement.set(detail ? `${message} ${detail}` : message);
    if (!action && (tone === 'success' || tone === 'info')) {
      const timer: ToastTimer = { remaining: 5000, startedAt: 0, pauses: new Set() };
      this.timers.set(id, timer);
      this.startTimer(id, timer);
    }
  }

  private startTimer(id: number, timer: ToastTimer): void {
    timer.startedAt = Date.now();
    timer.timeout = setTimeout(() => this.dismiss(id), timer.remaining);
  }
}
