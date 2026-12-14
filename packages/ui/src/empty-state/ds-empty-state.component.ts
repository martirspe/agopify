import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { DsIconComponent, type DsIconName } from '../icon/ds-icon.component';

@Component({
  selector: 'ds-empty-state',
  imports: [DsIconComponent],
  template: `
    <div class="ds-empty" role="status">
      <span class="ds-empty__visual" aria-hidden="true">
        <ng-content select="[dsEmptyVisual]">
          <ds-icon [name]="icon()" [size]="1.5" />
        </ng-content>
      </span>
      <h2 class="ds-empty__title">{{ title() }}</h2>
      <p class="ds-empty__body">{{ body() }}</p>
      <div class="ds-empty__actions">
        <ng-content />
      </div>
    </div>
  `,
  styles: `
    .ds-empty__visual {
      display: grid;
      place-items: center;
      box-sizing: border-box;
      inline-size: calc(var(--ds-space-12) + var(--ds-space-2));
      block-size: calc(var(--ds-space-12) + var(--ds-space-2));
      margin-block-end: var(--ds-space-2);
      border: var(--ds-border-width) solid var(--ds-color-divider);
      border-radius: var(--ds-radius-lg);
      background: var(--ds-color-bg);
      color: var(--ds-color-text-primary);
    }

    .ds-empty__actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--ds-space-3);
      margin-top: var(--ds-space-2);
    }

    .ds-empty__actions:empty {
      display: none;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DsEmptyStateComponent {
  readonly icon = input<DsIconName>('layers');
  readonly title = input.required<string>();
  readonly body = input.required<string>();
}
