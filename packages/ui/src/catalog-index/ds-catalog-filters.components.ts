import { ChangeDetectionStrategy, Component, ElementRef, input, output, viewChild } from '@angular/core';
import { DsCatalogIndexQueryDirective, DsCatalogIndexSearchComponent } from './ds-catalog-index.components';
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

@Component({
  selector: 'ds-catalog-filter-search',
  imports: [DsCatalogIndexSearchComponent, DsCatalogIndexQueryDirective, DsCatalogFilterChipsComponent, DsCatalogFilterPanelComponent, DsIconComponent],
  templateUrl: './ds-catalog-filter-search.component.html',
  host: { class: 'tw:block tw:min-w-0' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DsCatalogFilterSearchComponent {
  readonly queryId = input.required<string>();
  readonly panelId = input.required<string>();
  readonly searchLabel = input('Buscar y filtrar');
  readonly query = input('');
  readonly chips = input<readonly { key: string; label: string; removeLabel?: string }[]>([]);
  readonly expanded = input(false);
  readonly groupsExpanded = input(false);
  readonly panelLabel = input('Filtros');
  readonly options = input<readonly { value: string; label: string; selected?: boolean; icon?: DsIconName }[]>([]);
  readonly multiple = input(false);
  readonly clearable = input(false);
  readonly queryChange = output<string>();
  readonly queryFocus = output<void>();
  readonly queryClick = output<void>();
  readonly filterKeydown = output<KeyboardEvent>();
  readonly removeFilter = output<string>();
  readonly addFilter = output<void>();
  readonly chooseFilter = output<string>();
  readonly clearFilters = output<void>();
  readonly clearQuery = output<void>();
  private readonly search = viewChild.required<ElementRef<HTMLInputElement>>('search');

  get inputElement(): HTMLInputElement {
    return this.search().nativeElement;
  }
}
