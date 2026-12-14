import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { DsIconComponent, type DsIconName } from '../icon/ds-icon.component';

export type DsBannerTone = 'info' | 'success' | 'warning' | 'critical';

/** Page-level notice with a tonal background and projected actions. */
@Component({
  selector: 'ds-banner',
  standalone: true,
  imports: [NgTemplateOutlet, DsIconComponent],
  template: `
    @if (variant() === 'compact') {
      @if (disclosureLabel(); as label) {
        <details class="ds-banner ds-banner--compact" [attr.data-tone]="tone()">
          <summary class="ds-banner__row">
            <ng-container [ngTemplateOutlet]="compactHeader" />
            <span class="ds-banner__disclosure">
              {{ label }} <ds-icon name="chevronDown" [size]="0.85" aria-hidden="true" />
            </span>
          </summary>
          <div class="ds-banner__details"><ng-content select="[dsBannerDetails]" /></div>
        </details>
      } @else {
        <div class="ds-banner ds-banner--compact" [attr.data-tone]="tone()">
          <div class="ds-banner__row" [attr.role]="tone() === 'critical' ? 'alert' : 'status'">
            <ng-container [ngTemplateOutlet]="compactHeader" />
          </div>
        </div>
      }
    } @else {
    <div class="ds-banner" [attr.role]="tone() === 'critical' ? 'alert' : 'status'" [attr.data-tone]="tone()">
      <div class="ds-banner__body">
        @if (title()) {
          <strong class="ds-banner__title">{{ title() }}</strong>
        }
        <div class="ds-banner__content"><ng-content /></div>
      </div>
      <div class="ds-banner__action"><ng-content select="[dsBannerAction]" /></div>
    </div>
    }
    <ng-template #compactHeader>
      @if (icon(); as name) {
        <span class="ds-banner__icon"><ds-icon [name]="name" [size]="1" aria-hidden="true" /></span>
      }
      <span class="ds-banner__copy">
        @if (title()) { <strong>{{ title() }}</strong> }
        @if (description()) { <span>{{ description() }}</span> }
      </span>
    </ng-template>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    .ds-banner {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      justify-content: space-between;
      gap: var(--ds-space-3);
      padding: var(--ds-space-3) var(--ds-space-4);
      border: var(--ds-border-width) solid var(--ds-color-border);
      border-radius: var(--ds-radius-sm);
      background: var(--ds-color-surface);
      color: var(--ds-color-text-primary);
    }
    .ds-banner[data-tone='info'] {
      background: color-mix(in srgb, var(--ds-color-info) 8%, var(--ds-color-surface));
    }
    .ds-banner[data-tone='success'] {
      background: color-mix(in srgb, var(--ds-color-success-text) 8%, var(--ds-color-surface));
    }
    .ds-banner[data-tone='warning'] {
      background: color-mix(in srgb, var(--ds-color-warning) 12%, var(--ds-color-surface));
    }
    .ds-banner[data-tone='critical'] {
      background: color-mix(in srgb, var(--ds-color-danger) 8%, var(--ds-color-surface));
    }
    .ds-banner__body {
      min-width: 0;
      flex: 1 1 14rem;
      display: grid;
      gap: var(--ds-space-1);
    }
    .ds-banner__title {
      font-size: var(--ds-type-sm);
      font-weight: 650;
    }
    .ds-banner__content {
      font-size: var(--ds-type-sm);
      color: var(--ds-color-text-primary);
    }
    .ds-banner__action {
      display: flex;
      flex-wrap: wrap;
      gap: var(--ds-space-2);
      align-items: center;
    }
    .ds-banner__action:empty {
      display: none;
    }
    .ds-banner.ds-banner--compact {
      display: block;
      padding: 0;
      border-radius: var(--ds-console-card-radius, var(--ds-radius-lg));
      background: var(--ds-color-surface);
    }
    .ds-banner__row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--ds-space-2) var(--ds-space-3);
      padding: var(--ds-space-2) var(--ds-space-3);
      border-radius: inherit;
    }
    summary.ds-banner__row {
      min-block-size: var(--ds-touch-target);
      list-style: none;
      cursor: pointer;
    }
    summary.ds-banner__row::-webkit-details-marker { display: none; }
    summary.ds-banner__row:hover { background: var(--ds-color-surface-hover); }
    summary.ds-banner__row:focus-visible {
      outline: 2px solid var(--ds-color-focus-ring);
      outline-offset: -2px;
    }
    .ds-banner__icon {
      display: grid;
      flex: none;
      place-items: center;
      inline-size: var(--ds-space-8);
      block-size: var(--ds-space-8);
      border-radius: var(--ds-radius-md);
      background: var(--ds-color-surface-muted);
      color: var(--ds-color-text-secondary);
    }
    [data-tone='warning'] .ds-banner__icon {
      background: var(--ds-color-warning-bg);
      color: var(--ds-color-warning-text);
    }
    .ds-banner__copy {
      display: grid;
      flex: 1 1 10rem;
      min-inline-size: 0;
      overflow-wrap: anywhere;
      color: var(--ds-color-text-secondary);
      font-size: var(--ds-type-caption);
    }
    .ds-banner__copy strong {
      color: var(--ds-color-text-primary);
      font-size: var(--ds-type-sm);
      font-weight: var(--ds-console-weight-semibold, 600);
    }
    .ds-banner__disclosure {
      display: inline-flex;
      align-items: center;
      gap: var(--ds-space-2);
      margin-inline-start: auto;
      padding: var(--ds-space-2) var(--ds-space-3);
      border: var(--ds-border-width) solid var(--ds-color-border);
      border-radius: var(--ds-radius-pill);
      background: var(--ds-color-surface);
      font-size: var(--ds-type-sm);
      font-weight: var(--ds-console-weight-semibold, 600);
    }
    details[open] .ds-banner__disclosure ds-icon { transform: rotate(180deg); }
    .ds-banner__details { border-block-start: var(--ds-border-width) solid var(--ds-color-divider); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DsBannerComponent {
  readonly tone = input<DsBannerTone>('info');
  readonly title = input<string | null>(null);
  readonly variant = input<'default' | 'compact'>('default');
  readonly icon = input<DsIconName | null>(null);
  readonly description = input('');
  readonly disclosureLabel = input('');
}
