import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { DsButtonComponent, DsIconComponent } from '@agopify/ui';
import type { ProductMetafield } from '../../core/api/catalog-api.service';

export type CatalogMetafieldChange = {
  index: number;
  patch: Partial<ProductMetafield>;
};

@Component({
  selector: 'ds-catalog-metafields-editor',
  standalone: true,
  imports: [DsButtonComponent, DsIconComponent],
  templateUrl: './catalog-metafields-editor.component.html',
  styleUrl: './catalog-metafields-editor.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CatalogMetafieldsEditorComponent {
  readonly fields = input<ProductMetafield[]>([]);
  readonly label = input.required<string>();
  readonly emptyMessage = input.required<string>();
  readonly showNamespace = input(false);
  readonly heading = input<string | null>(null);
  readonly headingId = input<string | null>(null);
  readonly addLabel = input<string | null>(null);
  readonly fieldAdd = output<void>();
  readonly fieldChange = output<CatalogMetafieldChange>();
  readonly fieldRemove = output<number>();

  update(index: number, field: 'key' | 'value', value: string): void {
    this.fieldChange.emit({ index, patch: { [field]: value } });
  }
}
