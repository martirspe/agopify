import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { DsIconComponent } from '../icon/ds-icon.component';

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
  templateUrl: './ds-catalog-filter-panel.component.html',
  host: {
    class: 'catalog-index-filters__panel',
    role: 'listbox',
    '[attr.aria-label]': 'label()',
    '[attr.aria-multiselectable]': 'multiple() ? true : null',
    '(mousedown)': '$event.preventDefault()',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DsCatalogFilterPanelComponent {
  readonly label = input.required<string>();
  readonly options = input.required<readonly { value: string; label: string; selected?: boolean }[]>();
  readonly clearable = input(false);
  readonly multiple = input(false);
  readonly choose = output<string>();
  readonly clear = output<void>();
}
