import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { DsIconComponent, type DsIconName } from "../icon/ds-icon.component";

export type DsButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "danger-icon" | "option";

@Component({
  selector: "ds-button",
  standalone: true,
  imports: [DsIconComponent],
  template: `
    <button
      class="ds-button"
      [class.ds-button--primary]="variant() === 'primary'"
      [class.ds-button--secondary]="variant() === 'secondary'"
      [class.ds-button--ghost]="variant() === 'ghost'"
      [class.ds-button--danger]="variant() === 'danger'"
      [class.ds-button--danger-icon]="variant() === 'danger-icon'"
      [class.ds-button--option]="variant() === 'option'"
      [class.ds-button--block]="block()"
      [class.ds-button--busy]="busy()"
      [disabled]="disabled() || busy()"
      [attr.aria-busy]="busy() || null"
      [attr.type]="type()"
      [attr.form]="form()"
      [attr.aria-label]="label()"
      [attr.aria-pressed]="pressed()"
    >
      @if (icon(); as name) {
        <ds-icon [name]="name" [size]="0.9" />
      }
      <ng-content />
      @if (busy()) {
        <span class="ds-button__spinner" aria-hidden="true"></span>
      }
    </button>
  `,
  host: { "[class.ds-button-host--block]": "block()" },
  styleUrl: "./ds-button.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DsButtonComponent {
  readonly variant = input<DsButtonVariant>("primary");
  readonly icon = input<DsIconName | null>(null);
  readonly disabled = input(false);
  readonly busy = input(false);
  /** Stretches the button to the width of its container. */
  readonly block = input(false);
  /** Accessible name for icon-only buttons. */
  readonly label = input<string | null>(null);
  /** Native toggle state; null keeps ordinary buttons free of aria-pressed. */
  readonly pressed = input<boolean | null>(null);
  readonly type = input<"button" | "submit" | "reset">("button");
  /** Associates the native button with a form outside its ancestor tree. */
  readonly form = input<string | null>(null);
}
