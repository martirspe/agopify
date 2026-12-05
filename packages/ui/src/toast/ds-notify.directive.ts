import { DestroyRef, Directive, OnChanges, inject, input, type TemplateRef } from '@angular/core';
import { DsToastService, type DsToastTone } from './ds-toast.service';

@Directive({ selector: '[dsNotify]' })
export class DsNotifyDirective implements OnChanges {
  readonly dsNotify = input.required<string | null | undefined>();
  readonly dsNotifyTone = input<DsToastTone>('info');
  readonly dsNotifyDetail = input<string>();
  readonly dsNotifyAction = input<TemplateRef<unknown>>();

  private readonly notifications = inject(DsToastService);
  private readonly destroyRef = inject(DestroyRef);
  private id?: number;

  constructor() {
    this.destroyRef.onDestroy(() => this.dismiss());
  }

  ngOnChanges(): void {
    // Publish after view checking so the app host can render outside this view.
    queueMicrotask(() => {
      if (this.destroyRef.destroyed) return;
      const message = this.dsNotify();
      this.dismiss();
      if (message) this.id = this.notifications.show(
        this.dsNotifyTone(), message, this.dsNotifyDetail(), this.dsNotifyAction(),
      );
    });
  }

  private dismiss(): void {
    if (this.id !== undefined) this.notifications.dismiss(this.id);
    this.id = undefined;
  }
}
