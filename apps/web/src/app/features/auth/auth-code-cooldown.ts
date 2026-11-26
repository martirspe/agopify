import { DestroyRef, Injectable, inject, signal } from '@angular/core';

@Injectable()
export class AuthCodeCooldown {
  readonly remaining = signal(0);
  private timer: ReturnType<typeof setInterval> | undefined;
  constructor() {
    inject(DestroyRef).onDestroy(() => clearInterval(this.timer));
  }
  start(seconds: number): void {
    clearInterval(this.timer);
    const until = Date.now() + seconds * 1000;
    const update = () => {
      this.remaining.set(Math.max(0, Math.ceil((until - Date.now()) / 1000)));
      if (!this.remaining()) clearInterval(this.timer);
    };
    update();
    this.timer = setInterval(update, 1000);
  }
}
