import { inject, RESPONSE_INIT } from '@angular/core';
import type { ActivatedRouteSnapshot, Routes } from '@angular/router';
import { StoreApiService } from '../../core/store-api.service';

const loadComponent = () => import('./collections.page').then((module) => module.CollectionsPage);

export const collectionRoutes: Routes = [
  {
    path: 'colecciones', title: 'Colecciones', loadComponent,
    resolve: { collections: () => inject(StoreApiService).collections() },
  },
  {
    path: 'colecciones/:handle', title: 'Colección', loadComponent,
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
