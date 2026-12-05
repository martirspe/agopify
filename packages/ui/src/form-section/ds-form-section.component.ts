import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { DsIconComponent, type DsIconName } from '../icon/ds-icon.component';

@Component({
  selector: 'ds-form-section',
  imports: [DsIconComponent],
  templateUrl: './ds-form-section.component.html',
  styleUrl: './ds-form-section.component.scss',
  host: { '[class.ds-form-section--plain]': 'variant() === "plain"', '[class.ds-form-section--compact]': 'density() === "compact"', '[class.ds-form-section--tight]': 'density() === "tight"' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DsFormSectionComponent {
  /** Empty title hides the section header (Admin untitled cards: title field as hero). */
  readonly title = input('');
  readonly description = input('');
  readonly icon = input<DsIconName | null>(null);
  readonly variant = input<'panel' | 'plain'>('panel');
  readonly density = input<'comfortable' | 'compact' | 'tight'>('comfortable');
}
