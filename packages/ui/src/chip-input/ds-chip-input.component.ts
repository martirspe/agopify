import { ChangeDetectionStrategy, Component, ViewEncapsulation, input, output, viewChild } from '@angular/core';

import { DsIconComponent } from '../icon/ds-icon.component';
import { DsMenuComponent } from '../menu/ds-menu.component';

/** Shared field for selecting and removing a compact set of named values. */
@Component({
  selector: 'ds-chip-input',
  standalone: true,
  imports: [DsIconComponent, DsMenuComponent],
  templateUrl: './ds-chip-input.component.html',
  styleUrl: './ds-chip-input.component.scss',
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'ds-chip-input',
    '[attr.data-has-values]': 'items().length > 0',
  },
})
export class DsChipInputComponent {
  readonly label = input.required<string>();
  readonly addLabel = input.required<string>();
  readonly itemLabel = input.required<string>();
  readonly menuId = input.required<string>();
  readonly items = input<readonly string[]>([]);
  readonly remove = output<string>();
  readonly opened = output<void>();
  private readonly picker = viewChild<DsMenuComponent>('picker');

  close(): void {
    this.picker()?.close();
  }

  removeItem(value: string): void {
    this.remove.emit(value);
  }
}
