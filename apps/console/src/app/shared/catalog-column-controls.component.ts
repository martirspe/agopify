import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { DsButtonComponent, DsIconComponent } from '@agopify/ui';
import { CatalogColumnDragDirective } from './catalog-column-drag.directive';

@Component({
  selector: 'app-catalog-column-controls',
  imports: [CatalogColumnDragDirective, DsButtonComponent, DsIconComponent],
  templateUrl: './catalog-column-controls.component.html',
  host: { class: 'tw:block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CatalogColumnControlsComponent<ColumnId extends string> {
  readonly idPrefix = input.required<string>();
  readonly columns = input.required<readonly { id: ColumnId; label: string; shown: boolean }[]>();
  readonly columnMove = output<{ source: string; target: string }>();
  readonly columnToggle = output<ColumnId>();
}
