import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DsIconComponent } from '@agopify/ui';

@Component({
  selector: 'store-complaints-link',
  imports: [NgTemplateOutlet, RouterLink, DsIconComponent],
  template: `
    <ng-template #label>
      <ds-icon class="store-footer__book-icon" name="bookOpen" [size]="2" aria-hidden="true" />
      <span class="store-footer__book-copy">
        <strong>Libro de Reclamaciones</strong>
        <small>{{ storeName() }}</small>
      </span>
    </ng-template>
    @if (url(); as external) {
      <a class="store-btn store-footer__book" [href]="external" target="_blank" rel="noopener noreferrer"
        [attr.aria-label]="'Libro de Reclamaciones de ' + storeName() + ' (se abre en una pestaña nueva)'">
        <ng-container [ngTemplateOutlet]="label" />
        <ds-icon class="store-footer__book-end" name="externalLink" [size]="0.875" aria-hidden="true" />
      </a>
    } @else {
      <a class="store-btn store-footer__book" routerLink="/legal">
        <ng-container [ngTemplateOutlet]="label" />
        <ds-icon class="store-footer__book-end" name="arrowRight" [size]="0.875" aria-hidden="true" />
      </a>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StoreComplaintsLinkComponent {
  readonly url = input<string | null>();
  readonly storeName = input.required<string>();
}
