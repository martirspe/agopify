import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DsIconComponent, type DsIconName } from '@agopify/ui';
import { ConsoleRailTooltipDirective } from './console-rail-tooltip.directive';

export type ConsoleNavigationItem = {
  path: string;
  label: string;
  icon: DsIconName;
  parentPath?: string;
  section?: string;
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
  private closeTimer?: ReturnType<typeof setTimeout>;
  readonly groups = input.required<readonly ConsoleNavigationGroup[]>();
  readonly compact = input(false);
  readonly mobile = input(false);
  readonly newOrderCount = input(0);
  readonly label = input('Secciones de tu negocio');
  readonly active = input.required<(item: ConsoleNavigationItem) => boolean>();
  readonly navigated = output<void>();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.cancelClose());
  }

  protected openBranch(panel: HTMLElement, focus = false): void {
    this.cancelClose();
    if (typeof panel.showPopover !== 'function') return;
    if (!panel.matches(':popover-open')) {
      const trigger = panel.previousElementSibling as HTMLElement;
      const rail = trigger.closest('#console-navigation') ?? trigger;
      const bounds = trigger.getBoundingClientRect();
      panel.style.top = `${bounds.top}px`;
      panel.showPopover();
      const { width, height } = panel.getBoundingClientRect();
      panel.style.left = `${Math.max(8, Math.min(rail.getBoundingClientRect().right + 6, window.innerWidth - width - 8))}px`;
      panel.style.top = `${Math.max(8, Math.min(bounds.top, window.innerHeight - height - 8))}px`;
    }
    if (focus) panel.querySelector<HTMLElement>('a')?.focus();
  }

  protected cancelClose(): void {
    clearTimeout(this.closeTimer);
  }

  protected setBranchExpanded(panel: HTMLElement, event: Event): void {
    panel.previousElementSibling?.setAttribute('aria-expanded', String((event as ToggleEvent).newState === 'open'));
  }

  protected closeBranch(panel: HTMLElement, delayed = false): void {
    this.cancelClose();
    if (delayed) {
      this.closeTimer = setTimeout(() => {
        if (!panel.contains(panel.ownerDocument.activeElement)) this.closeBranch(panel);
      }, 160);
    }
    else if (typeof panel.hidePopover === 'function') panel.hidePopover();
  }

  protected onBranchKey(event: KeyboardEvent, panel: HTMLElement): void {
    if (event.key === 'ArrowDown' && event.target === panel.previousElementSibling) {
      event.preventDefault();
      this.openBranch(panel, true);
    } else if (event.key === 'Escape' && panel.matches(':popover-open')) {
      event.preventDefault();
      event.stopPropagation();
      (panel.previousElementSibling as HTMLElement).focus();
      this.closeBranch(panel);
    }
  }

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
