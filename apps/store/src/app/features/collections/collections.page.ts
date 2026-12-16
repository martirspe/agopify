import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import type { PublicCollection, PublicCollectionDetail } from '@agopify/contracts';
import { ProductCardComponent } from '../../components/product-card.component';

@Component({
  imports: [RouterLink, ProductCardComponent],
  templateUrl: './collections.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CollectionsPage {
  private readonly data = toSignal(inject(ActivatedRoute).data, { requireSync: true });
  readonly detail = computed(() => this.data()['detail'] as PublicCollectionDetail | null | undefined);
  readonly collections = computed(() => this.data()['collections'] as PublicCollection[] | undefined);
}
