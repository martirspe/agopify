import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DsIconComponent, type DsIconName } from '@agopify/ui';
import { ConsoleRailTooltipDirective } from './console-rail-tooltip.directive';

export type ConsoleNavigationItem = { path: string; label: string; icon: DsIconName };
export type ConsoleNavigationGroup = {
  id: string;
  label: string | null;
  items: readonly ConsoleNavigationItem[];
};

/** Extracted from the business shell so both surfaces render the same navigation. */
@Component({
  selector: 'app-console-navigation-links',
  standalone: true,
  imports: [RouterLink, DsIconComponent, ConsoleRailTooltipDirective],
  templateUrl: './console-navigation-links.component.html',
  host: { class: 'tw:contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConsoleNavigationLinksComponent {
  readonly groups = input.required<readonly ConsoleNavigationGroup[]>();
  readonly compact = input(false);
  readonly label = input('Secciones de tu negocio');
  readonly active = input.required<(item: ConsoleNavigationItem) => boolean>();
  readonly navigated = output<void>();
}
