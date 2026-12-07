import { ChangeDetectionStrategy, Component, ViewEncapsulation, input } from '@angular/core';

/**
 * Projects a native checkbox as a switch or a compact selection control.
 * Preserves Angular forms, label click, disabled/fieldset and indeterminate.
 */
@Component({
  selector: 'ds-checkbox',
  templateUrl: './ds-checkbox.component.html',
  styleUrl: './ds-checkbox.component.scss',
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DsCheckboxComponent {
  /** `panel` = setting row (switch trailing); `inline` = compact labeled switch. */
  readonly variant = input<'panel' | 'inline'>('panel');
  readonly appearance = input<'switch' | 'checkbox'>('switch');
  readonly description = input('');

  protected preserveFocusUntilActivation(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    if (event.button === 0 && !target.closest('input, button, a, select, textarea')) {
      // Let the label's click focus and toggle the input before a popover handles focus loss.
      event.preventDefault();
    }
  }
}
