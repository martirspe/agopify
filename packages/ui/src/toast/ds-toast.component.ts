import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { DsIconComponent } from '../icon/ds-icon.component';
import { DsToastService } from './ds-toast.service';

@Component({
  selector: 'ds-toast',
  imports: [DsIconComponent, NgTemplateOutlet],
  templateUrl: './ds-toast.component.html',
  styleUrl: './ds-toast.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DsToastComponent {
  protected readonly notifications = inject(DsToastService);
  protected readonly icons = { success: 'check', info: 'info', warning: 'alert', error: 'alert' } as const;

  protected onFocusOut(event: FocusEvent, id: number): void {
    const card = event.currentTarget as HTMLElement;
    if (!card.contains(event.relatedTarget as Node | null)) {
      this.notifications.setPaused(id, 'focus', false);
    }
  }
}
