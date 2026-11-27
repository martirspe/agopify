import { DestroyRef, Injectable, inject, signal } from '@angular/core';

@Injectable()
export class DsToastService {
  private readonly destroyRef = inject(DestroyRef);
  private readonly current = signal<{ message: string; detail?: string } | null>(null);
  private timeout?: ReturnType<typeof setTimeout>;
  readonly toast = this.current.asReadonly();

  constructor() {
    this.destroyRef.onDestroy(() => this.clear());
  }

  success(message: string, detail?: string): void {
    if (this.destroyRef.destroyed) return;
    clearTimeout(this.timeout);
    this.current.set({ message, detail });
    this.timeout = setTimeout(() => this.clear(), 5000);
  }

  clear(): void {
    clearTimeout(this.timeout);
    this.timeout = undefined;
    this.current.set(null);
  }
}
