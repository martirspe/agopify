import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { DsIconComponent, type DsIconName } from '../icon/ds-icon.component';

/** Native disclosure provides keyboard, expanded state and SSR support. */
@Component({
  selector: 'ds-disclosure',
  imports: [DsIconComponent],
  templateUrl: './ds-disclosure.component.html',
  styleUrl: './ds-disclosure.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.ds-disclosure--menu]': 'variant() === "menu"' },
})
export class DsDisclosureComponent {
  readonly title = input.required<string>();
  readonly detail = input('');
  readonly icon = input<DsIconName | null>(null);
  readonly open = input(false);
  readonly openChange = output<boolean>();
  readonly group = input<string | null>(null);
  readonly variant = input<'default' | 'menu'>('default');
}
