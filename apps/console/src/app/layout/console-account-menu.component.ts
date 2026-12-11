import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DsAppearanceComponent, DsIconComponent, DsMenuComponent } from '@agopify/ui';
import type { ConsoleNavigationItem } from './console-navigation-links.component';
import { ConsoleRailTooltipDirective } from './console-rail-tooltip.directive';

@Component({
  selector: 'app-console-account-menu',
  imports: [RouterLink, DsAppearanceComponent, DsIconComponent, DsMenuComponent, ConsoleRailTooltipDirective],
  templateUrl: './console-account-menu.component.html',
  host: { class: 'tw:contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConsoleAccountMenuComponent {
  readonly menuId = input.required<string>();
  readonly title = input.required<string>();
  readonly triggerLabel = input('');
  readonly initials = input.required<string>();
  readonly userName = input.required<string>();
  readonly userEmail = input.required<string>();
  readonly compact = input(false);
  readonly items = input<readonly ConsoleNavigationItem[]>([]);
  readonly helpItem = input<ConsoleNavigationItem>();
  readonly logoutDisabled = input(false);
  readonly navigated = output<void>();
  readonly logoutRequested = output<void>();

  protected readonly triggerText = computed(() => this.triggerLabel() || this.title());
}
