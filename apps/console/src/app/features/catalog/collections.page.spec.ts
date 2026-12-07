import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { expect, it } from 'vitest';
import { CatalogApiService, type CollectionDto } from '../../core/api/catalog-api.service';
import { CollectionsPage } from './collections.page';

it('applies, clears and restores search filters in the collections index', async () => {
  const rows: CollectionDto[] = [
    { id: 'summer', handle: 'verano', title: 'Verano', sortOrder: 0, isPublished: true },
    { id: 'winter', handle: 'invierno', title: 'Invierno', sortOrder: 1, isPublished: false },
  ];
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: 'products/collections', component: CollectionsPage }]),
      { provide: CatalogApiService, useValue: { listCollections: async () => rows } },
    ],
  });
  const harness = await RouterTestingHarness.create();
  const page = await harness.navigateByUrl('/products/collections?q=Verano', CollectionsPage);
  const router = TestBed.inject(Router);
  const root = harness.routeNativeElement!;
  const search = root.querySelector<HTMLInputElement>('input[type="search"]')!;
  expect(search.value).toBe('Verano');
  expect(page.visible().map(row => row.id)).toEqual(['summer']);

  search.focus();
  harness.detectChanges();
  const published = Array.from(root.querySelectorAll<HTMLButtonElement>('#collections-filter-panel [role="option"]'))
    .find(option => option.textContent.trim() === 'Publicadas')!;
  published.click();
  await harness.fixture.whenStable();
  harness.detectChanges();
  expect(router.parseUrl(router.url).queryParams).toEqual({ q: 'Verano', estado: 'published' });

  root.querySelector<HTMLButtonElement>('ds-catalog-filter-chips button[aria-label^="Quitar filtro"]')!.click();
  await harness.fixture.whenStable();
  harness.detectChanges();
  expect(router.parseUrl(router.url).queryParams).toEqual({ q: 'Verano' });

  search.click();
  harness.detectChanges();
  Array.from(root.querySelectorAll<HTMLButtonElement>('#collections-filter-panel button'))
    .find(button => button.textContent.trim() === 'Limpiar filtros')!.click();
  await harness.fixture.whenStable();
  harness.detectChanges();
  expect(search.value).toBe('');
  expect(page.visible()).toHaveLength(2);
});

it('reorders the collections heading and cells with the shared column grip', async () => {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: 'products/collections', component: CollectionsPage }]),
      {
        provide: CatalogApiService,
        useValue: {
          listCollections: async (): Promise<CollectionDto[]> => [
            { id: 'summer', handle: 'verano', title: 'Verano', sortOrder: 0, isPublished: true, _count: { products: 4 } },
          ],
        },
      },
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl('/products/collections', CollectionsPage);
  const root = harness.routeNativeElement!;
  root.querySelector<HTMLButtonElement>('button[aria-controls="collections-index-columns"]')!.click();
  harness.detectChanges();
  root.querySelector<HTMLButtonElement>('button[aria-label="Mover Canales de venta"]')!
    .dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
  await harness.fixture.whenStable();
  harness.detectChanges();

  expect(TestBed.inject(Router).parseUrl(TestBed.inject(Router).url).queryParams['columnas']).toBe('imagen,productos,canales,condiciones');
  const heading = Array.from(root.querySelectorAll('table thead th'), cell => cell.textContent.trim()).filter(Boolean);
  expect(heading).toEqual(['Imagen', 'Título', 'Productos', 'Canales de venta', 'Condiciones']);
  const entry = root.querySelector('table tbody tr')!;
  expect(Array.from(entry.children).slice(-3).map(cell => cell.textContent.trim())).toEqual(['4', 'Tienda online', 'Selección manual']);
});
