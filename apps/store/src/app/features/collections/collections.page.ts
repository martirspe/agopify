import { ChangeDetectionStrategy, Component, computed, inject, RESPONSE_INIT } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink, type ActivatedRouteSnapshot, type Routes } from '@angular/router';
import type { PublicCollection, PublicCollectionDetail } from '@agopify/contracts';
import { ProductCardComponent } from '../../components/product-card.component';
import { StoreApiService } from '../../core/store-api.service';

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

export const collectionRoutes: Routes = [
  {
    path: 'colecciones', title: 'Colecciones', component: CollectionsPage,
    resolve: { collections: () => inject(StoreApiService).collections() },
  },
  {
    path: 'colecciones/:handle', title: 'Colección', component: CollectionsPage,
    resolve: {
      detail: async (route: ActivatedRouteSnapshot) => {
        const response = inject(RESPONSE_INIT, { optional: true });
        const detail = await inject(StoreApiService).collection(route.paramMap.get('handle') ?? '');
        if (!detail && response) response.status = 404;
        return detail;
      },
    },
  },
];
