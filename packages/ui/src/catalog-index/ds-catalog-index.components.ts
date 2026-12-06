import { ChangeDetectionStrategy, Component, Directive, input, output } from '@angular/core';
import { DsIconComponent } from '../icon/ds-icon.component';

@Component({
  selector: 'div[dsCatalogIndexControls]',
  template: '<ng-content />',
  host: { class: 'tw:console-index-filter-controls' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DsCatalogIndexControlsComponent {}

@Component({
  selector: 'label[dsCatalogIndexSelector]',
  template: '<ng-content />',
  host: { class: 'tw:console-index-selector' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DsCatalogIndexSelectorComponent {}

@Component({
  selector: 'div[dsCatalogIndexSearch]',
  imports: [DsIconComponent],
  template: '<ds-icon name="search" [size]="1" class="tw:shrink-0 tw:text-muted" aria-hidden="true" /><ng-content />',
  host: { class: 'tw:console-search-interaction console-catalog-filter-search' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DsCatalogIndexSearchComponent {}

@Component({
  selector: '[dsCatalogIndexHeading]',
  template: '<ng-content />',
  host: { class: 'tw:console-index-heading tw:console-index-heading-compact' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DsCatalogIndexHeadingComponent {}

@Component({
  selector: '[dsCatalogIndexRow]',
  template: '<ng-content />',
  host: { class: 'tw:console-index-row-highlight' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DsCatalogIndexRowComponent {}

@Component({
  selector: 'span[dsCatalogIndexThumbnail]',
  imports: [DsIconComponent],
  template: `
    @if (src(); as url) {
      <img [src]="url" alt="" class="tw:h-full tw:w-full tw:object-cover" loading="lazy" width="32" height="32" (error)="imageError.emit(url)" />
    } @else {
      <ds-icon name="image" aria-hidden="true" class="tw:text-muted" />
    }
  `,
  host: {
    class: 'console-catalog-thumb tw:grid tw:shrink-0 tw:place-items-center tw:overflow-hidden tw:rounded-sm tw:border tw:border-solid tw:border-border tw:bg-canvas',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DsCatalogIndexThumbnailComponent {
  readonly src = input<string | null | undefined>();
  readonly imageError = output<string>();
}

@Component({
  selector: 'div[dsCatalogIndexToolbar]',
  template: '<ng-content />',
  host: { class: 'tw:relative tw:console-index-filter-toolbar console-catalog-filter-toolbar' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DsCatalogIndexToolbarComponent {}

/** Shared index surface. Feature templates supply filters, rows, and actions. */
@Component({
  selector: 'div[dsCatalogIndex]',
  template: '<ng-content />',
  host: { class: 'tw:console-index-open console-catalog-index' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DsCatalogIndexComponent {}

@Directive({
  selector: 'input[dsCatalogIndexQuery]',
  host: {
    type: 'search',
    class: 'tw:console-search-input-feedback',
    'data-focus-chrome': 'parent',
    maxlength: '200',
    autocomplete: 'off',
  },
})
export class DsCatalogIndexQueryDirective {}

@Component({
  selector: 'ul[dsCatalogIndexList]',
  template: '<ng-content />',
  host: { class: 'tw:console-index-row-stack' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DsCatalogIndexListComponent {}

@Directive({
  selector: 'button[dsCatalogIndexEntry]',
  host: {
    type: 'button',
    'data-interactive-surface': '',
    class: 'console-catalog-grid console-catalog-entry tw:console-index-row tw:grid tw:w-full tw:cursor-pointer tw:items-center tw:gap-x-4 tw:border-0 tw:bg-transparent tw:text-start tw:text-foreground',
  },
})
export class DsCatalogIndexEntryDirective {}
