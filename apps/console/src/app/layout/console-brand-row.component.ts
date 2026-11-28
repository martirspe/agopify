import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DsIconComponent } from '@agopify/ui';
import { ConsoleRailTooltipDirective } from './console-rail-tooltip.directive';

@Component({
  selector: 'app-console-brand-row',
  standalone: true,
  imports: [RouterLink, DsIconComponent, ConsoleRailTooltipDirective],
  templateUrl: './console-brand-row.component.html',
  host: { class: 'tw:contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConsoleBrandRowComponent {
  readonly compact = input(false);
  readonly mobile = input(false);
  readonly contextLocked = input(false);
  readonly home = input('/get-started');
  readonly toggled = output<void>();
  readonly closed = output<void>();
}
