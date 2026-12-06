import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DsIconComponent, type DsIconName } from '@agopify/ui';
import { ConsoleRailTooltipDirective } from './console-rail-tooltip.directive';

export type ConsoleNavigationItem = {
  path: string;
  label: string;
  icon: DsIconName;
  parentPath?: string;
};
export type ConsoleNavigationGroup = {
  id: string;
  label: string | null;
  items: readonly ConsoleNavigationItem[];
};

/** Extracted from the business shell so both surfaces render the same navigation. */
@Component({
  selector: 'app-console-navigation-links',
  standalone: true,
  imports: [NgTemplateOutlet, RouterLink, DsIconComponent, ConsoleRailTooltipDirective],
  templateUrl: './console-navigation-links.component.html',
  host: { class: 'tw:contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConsoleNavigationLinksComponent {
  readonly groups = input.required<readonly ConsoleNavigationGroup[]>();
  readonly compact = input(false);
  readonly mobile = input(false);
  readonly label = input('Secciones de tu negocio');
  readonly active = input.required<(item: ConsoleNavigationItem) => boolean>();
  readonly navigated = output<void>();

  protected readonly sections = computed(() => this.groups().map(group => {
    const paths = new Set(group.items.map(item => item.path));
    return {
      ...group,
      entries: group.items
        .filter(item => !item.parentPath || !paths.has(item.parentPath))
        .map(item => ({
          item,
          children: group.items.filter(child => child.parentPath === item.path),
        })),
    };
  }));
}
