import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { DsIconComponent } from '../icon/ds-icon.component';
import { DsCheckboxComponent } from '../checkbox/ds-checkbox.component';
import type { DsIconName } from '../icon/ds-icon.component';

@Component({
  selector: 'ds-catalog-filter-chips',
  imports: [DsIconComponent],
  templateUrl: './ds-catalog-filter-chips.component.html',
  host: { class: 'console-catalog-filter-chips', role: 'group', 'aria-label': 'Filtros aplicados' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DsCatalogFilterChipsComponent {
  readonly chips = input.required<readonly { key: string; label: string; removeLabel?: string }[]>();
  readonly panelExpanded = input<boolean>();
  readonly remove = output<string>();
  readonly add = output<void>();
}

@Component({
  selector: 'ds-catalog-filter-panel',
  imports: [DsCheckboxComponent, DsIconComponent],
  templateUrl: './ds-catalog-filter-panel.component.html',
  host: {
    class: 'catalog-index-filters__panel',
    '[attr.role]': 'multiple() ? "dialog" : "listbox"',
    '[attr.aria-label]': 'label()',
    '(mousedown)': 'keepPanelOpen($event)',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DsCatalogFilterPanelComponent {
  readonly label = input.required<string>();
  readonly options = input.required<readonly { value: string; label: string; selected?: boolean; icon?: DsIconName }[]>();
  readonly clearIcon = input<DsIconName>();
  readonly clearable = input(false);
  readonly multiple = input(false);
  readonly choose = output<string>();
  readonly clear = output<void>();

  keepPanelOpen(event: MouseEvent): void {
    // Keep focus until the label forwards the click to its native checkbox.
    if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
  }
}
