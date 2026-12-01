import { ChangeDetectionStrategy, Component, TemplateRef, input, output } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { DsModalDirective } from '@agopify/ui';

/** Shared desktop rail and mobile drawer for business and platform sessions. */
@Component({
  selector: 'app-console-sidebar', standalone: true,
  imports: [NgTemplateOutlet, DsModalDirective],
  templateUrl: './console-sidebar.component.html',
  host: { class: 'tw:contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConsoleSidebarComponent {
  readonly navigation = input.required<TemplateRef<unknown>>();
  readonly collapsed = input(false);
  readonly contextLocked = input(false);
  readonly trial = input(false);
  readonly mobileOpen = input(false);
  readonly closed = output<void>();
}
