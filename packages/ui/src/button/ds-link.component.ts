import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import type { DsButtonVariant } from "./ds-button.component";
import { DsIconComponent, type DsIconName } from "../icon/ds-icon.component";

/** Native navigation with the shared action appearance, without a nested button. */
@Component({
  selector: "a[dsLink]",
  imports: [DsIconComponent],
  template: `
    @if (icon(); as name) {
      <ds-icon [name]="name" [size]="0.9" />
    }
    <ng-content />
  `,
  styleUrl: "./ds-button.scss",
  host: {
    class: "ds-button",
    "[class.ds-button--primary]": "variant() === 'primary'",
    "[class.ds-button--secondary]": "variant() === 'secondary'",
    "[class.ds-button--ghost]": "variant() === 'ghost'",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DsLinkComponent {
  readonly icon = input<DsIconName | null>(null);
  readonly variant = input<Exclude<DsButtonVariant, "danger" | "danger-icon">>("primary");
}
