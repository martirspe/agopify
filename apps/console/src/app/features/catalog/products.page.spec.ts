import { ConsoleAssistantApiService } from '../../core/api/console-assistant-api.service';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { Component, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';
import { DsConfirmService } from '@agopify/ui';
import { CatalogApiService, type CreateProductPayload, type ProductContentPolicy, type ProductDto, type UpdateProductPayload } from '../../core/api/catalog-api.service';
import { IntegrationsStateService } from '../../core/integrations/integrations-state.service';
import { AuthApiService } from '../../core/auth/auth-api.service';
import { StoreApiService, type StoreSettingsView } from '../../core/api/store-api.service';
import { ProductsPage } from './products.page';
import { ShippingUnitInputDirective } from './shipping-unit-input.directive';
import { catalogCsv, catalogStock, filterCatalog, type CatalogListState } from './catalog-list';

const product = (id: string): ProductDto => ({
  id, handle: id, name: `Producto ${id}`, descriptionShort: 'Descripción para comprar este producto', descriptionFull: null, categories: [],
  basePriceCents: 10000, currency: 'PEN', kind: 'PRODUCT', durationMinutes: null, serviceMode: null, digitalAccessUrl: null, digitalInstructions: null,
  status: 'ACTIVE', isAvailable: true, stockUnlimited: true, stockQty: null, isPublishedOnStore: false, compareAtPriceCents: null, brand: null, sku: null,
  line: null, details: null, variants: [], media: [], components: [], createdAt: '2026-10-05', updatedAt: '2026-10-05',
});

const flushFocus = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

@Component({
  imports: [ReactiveFormsModule, ShippingUnitInputDirective],
  template: '<input type="number" [formControl]="measurement" [shippingUnitFactor]="factor()" />',
})
class ShippingMeasurementHost {
  readonly factor = signal(1);
  readonly measurement = new FormControl<number | null>(2.54, [Validators.min(0), Validators.max(3)]);
}

describe('shipping measurement units', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('converts the display without changing the saved value or dirty state', () => {
    const fixture = TestBed.createComponent(ShippingMeasurementHost);
    fixture.detectChanges();
    const { factor, measurement } = fixture.componentInstance;
    const field = fixture.nativeElement.querySelector('input') as HTMLInputElement;
    factor.set(2.54);
    fixture.detectChanges();
    expect(field.value).toBe('1');
    expect(measurement.value).toBe(2.54);
    expect(measurement.pristine).toBe(true);

    field.value = '2';
    field.dispatchEvent(new Event('input'));
    expect(measurement.value).toBe(5.08);
    expect(measurement.hasError('max')).toBe(true);
    field.value = '';
    field.dispatchEvent(new Event('input'));
    expect(measurement.value).toBeNull();
  });

  it('converts grams, ounces and pounds without rounding until persistence', () => {
    const fixture = TestBed.createComponent(ShippingMeasurementHost);
    const { factor, measurement } = fixture.componentInstance;
    factor.set(0.001);
    fixture.detectChanges();
    const field = fixture.nativeElement.querySelector('input') as HTMLInputElement;
    field.value = '250';
    field.dispatchEvent(new Event('input'));
    expect(measurement.value).toBe(0.25);
    factor.set(0.028349523125);
    fixture.detectChanges();
    expect(field.valueAsNumber).toBeCloseTo(8.81849, 4);
    expect(measurement.value).toBe(0.25);

    factor.set(0.45359237);
    fixture.detectChanges();
    expect(field.valueAsNumber).toBeCloseTo(0.551156, 5);
    field.value = '2';
    field.dispatchEvent(new Event('input'));
    expect(measurement.value).toBe(0.90718474);
  });
});

describe('set editor round trip', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  });
  afterEach(() => { TestBed.resetTestingModule(); vi.unstubAllGlobals(); });
  it('selects persisted IDs after options render, modifies pieces, saves and hydrates again', async () => {
    const first = product('piece-a'); const second = product('piece-b');
    let set: ProductDto = product('set');
    const persist = (payload: CreateProductPayload | UpdateProductPayload): ProductDto => {
      set = { ...set, name: payload.name ?? set.name, components: (payload.components ?? []).map((row) => {
        const piece = [first, second].find((item) => item.id === row.productId)!;
        return { id: 'recipe', componentId: row.productId, quantity: row.quantity, component: { id: piece.id, name: piece.name, handle: piece.handle, sku: null } };
      }) }; return set;
    };
    const api = {
      list: vi.fn(async () => [first, second, set]), categories: vi.fn(async () => []),
      create: vi.fn(async (payload: CreateProductPayload) => persist(payload)),
      update: vi.fn(async (_id: string, payload: UpdateProductPayload) => persist(payload)),
    };
    TestBed.configureTestingModule({ imports: [ProductsPage], providers: [
      { provide: CatalogApiService, useValue: api }, { provide: IntegrationsStateService, useValue: { isActive: () => true } },
      { provide: AuthApiService, useValue: { isManager: () => true } },
      { provide: DsConfirmService, useValue: { confirm: async () => true } },
      { provide: ActivatedRoute, useValue: { queryParamMap: of(convertToParamMap({})) } },
      { provide: Router, useValue: { navigate: async () => true } },
    ] });
    const fixture = TestBed.createComponent(ProductsPage); const page = fixture.componentInstance;
    fixture.detectChanges(); await fixture.whenStable();
    page.openCreate(); page.productForm.patchValue({ name: 'Set de prueba', handle: 'test-set', descriptionShort: 'Dos piezas para completar tu selección', price: 100 });
    page.toggleSet(true); page.updateComponent(0, { productId: first.id, quantity: 2 }); await page.saveProduct();
    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ components: [{ productId: first.id, quantity: 2 }] }));
    page.openEdit(set); fixture.detectChanges(); await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('[formControlName="name"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('input[type="file"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[formControlName="price"]')).not.toBeNull();
    expect(page.editorPublicationSummary()).toBe('Sin canales seleccionados');
    expect(page.components()[0]).toEqual({ productId: first.id, quantity: 2 });
    page.updateComponent(0, { productId: second.id, quantity: 3 });
    await page.saveProduct();
    expect(api.update).toHaveBeenCalledWith('set', expect.objectContaining({ components: [{ productId: second.id, quantity: 3 }] }));
    page.openEdit(set); fixture.detectChanges(); await fixture.whenStable();
    const next = fixture.nativeElement.querySelector('.variant-row--set select') as HTMLSelectElement;
    expect(next.value).toBe(second.id); expect(page.components()[0].quantity).toBe(3);
    page.removeComponent(0); page.addComponent(); expect(page.components()).toHaveLength(1);

    page.openEdit({ ...first, variants: [{ id: 'variant-a', option1Name: 'Color', option1Value: 'Negro', priceCents: 10000, stockQty: 2, isAvailable: true }] });
    page.updateAxis(0, { values: 'Negro, Blanco' });
    const saves = api.update.mock.calls.length;
    await page.saveProduct();
    expect(api.update.mock.calls.length).toBe(saves);
    expect(page.errorMessage()).toContain('Completa las opciones');
    page.generateVariants();
    await page.saveProduct();
    expect(api.update).toHaveBeenLastCalledWith(first.id, expect.objectContaining({ variants: [
      expect.objectContaining({ id: 'variant-a', expectedStockQty: 2, stockQty: 2 }),
      expect.objectContaining({ options: [{ name: 'Color', value: 'Blanco' }], stockQty: 0 }),
    ] }));
  });
});

describe('catalog management', () => {
  beforeEach(() => vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} })));
  afterEach(() => { TestBed.resetTestingModule(); vi.unstubAllGlobals(); });
  const state: CatalogListState = { kind: 'all', query: '', status: 'all', publication: 'all', sort: 'name', page: 1, pageSize: 25 };

  it('filters organization values from the catalog and stages additions and removals', async () => {
    const { page, fixture, api } = await setup();
    await vi.waitFor(() => expect(page.loading()).toBe(false));
    const source = { ...product('source'), categories: ['Edición especial', 'Verano'], tags: ['Envío gratis'] };
    page.products.set([source]);
    page.openCreate();
    fixture.detectChanges();

    expect(page.organizationMatches('collection', 'edicion')).toEqual(['Edición especial']);
    expect(page.organizationMatches('tag', 'envio')).toEqual(['Envío gratis']);
    const root: HTMLElement = fixture.nativeElement;
    const panel = root.querySelector<HTMLElement>('#product-collections')!;
    const trigger = panel.previousElementSibling as HTMLButtonElement;
    const search = panel.querySelector<HTMLInputElement>('input[type="search"]')!;
    panel.showPopover = vi.fn();
    panel.hidePopover = vi.fn();
    vi.spyOn(search, 'getClientRects').mockReturnValue({ length: 1 } as DOMRectList);
    trigger.click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(search);
    search.value = 'edicion';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    const option = panel.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(document.activeElement).toBe(option);
    option.click();
    fixture.detectChanges();
    expect(option.checked).toBe(true);
    option.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(document.activeElement).toBe(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    trigger.click();
    fixture.detectChanges();
    search.value = 'Invierno';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    search.dispatchEvent(enter);
    fixture.detectChanges();
    expect(enter.defaultPrevented).toBe(true);
    expect(page.categoryChips()).toEqual(['Edición especial', 'Invierno']);
    expect(document.activeElement).toBe(trigger);
    page.toggleOrganizationValue('tag', 'Envío gratis');
    expect(page.tags()).toEqual(['Envío gratis']);
    page.toggleOrganizationValue('tag', 'Envío gratis');
    expect(page.tags()).toEqual([]);
    expect(api.update).not.toHaveBeenCalled();
  });

  it('stages channel selection in the publication dialog until applied', async () => {
    const { page } = await setup();
    await vi.waitFor(() => expect(page.loading()).toBe(false));
    page.openEdit(product('active'));
    const original = page.productForm.getRawValue();
    page.openEditorPublication();
    page.toggleAllEditorPublicationChannels(true);
    expect(page.editorPublicationDraft()?.size).toBe(page.publicationChannels().length);
    expect(page.productForm.getRawValue()).toEqual(original);
    page.toggleAllEditorPublicationChannels(false);
    expect(page.editorPublicationDraft()?.size).toBe(0);
    page.toggleAllEditorPublicationChannels(true);
    page.applyEditorPublication();
    expect(page.editorPublicationDraft()).toBeNull();
    for (const channel of page.publicationChannels()) {
      expect(page.productForm.controls[channel.field].value).toBe(true);
    }
  });

  it('limits new or revised short descriptions while allowing the unchanged legacy value', async () => {
    const { page, fixture } = await setup();
    await vi.waitFor(() => expect(page.loading()).toBe(false));
    const legacy = 'a'.repeat(340);
    page.openEdit({ ...product('legacy'), descriptionShort: legacy });
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const brief = root.querySelector<HTMLTextAreaElement>('[formControlName="descriptionShort"]')!;
    expect(root.querySelector('[formControlName="name"]')?.closest('label')?.nextElementSibling).toBe(brief.closest('label'));
    expect(brief.maxLength).toBe(300);
    const description = page.productForm.controls.descriptionShort;
    expect(description.valid).toBe(true);
    description.setValue('b'.repeat(301));
    expect(description.hasError('maxlength')).toBe(true);
    description.setValue('b'.repeat(300));
    expect(description.valid).toBe(true);
    page.openCreate();
    description.setValue(legacy);
    expect(description.hasError('maxlength')).toBe(true);
  });

  it('closes search filters when focus moves to another toolbar menu', async () => {
    const { page, fixture } = await setup();
    await vi.waitFor(() => expect(page.loading()).toBe(false));
    page.products.set([product('active')]);
    fixture.detectChanges();

    const root: HTMLElement = fixture.nativeElement;
    const search = root.querySelector<HTMLInputElement>('input[aria-controls="catalog-filter-panel"]')!;
    for (const id of ['products-index-status', 'products-index-sort']) {
      search.dispatchEvent(new FocusEvent('focus'));
      fixture.detectChanges();
      expect(root.querySelector('#catalog-filter-panel')).not.toBeNull();

      root.querySelector(`button[aria-controls="${id}"]`)!
        .dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      fixture.detectChanges();
      expect(root.querySelector('#catalog-filter-panel')).toBeNull();
    }
  });

  it('suggests available facets as the user types and keeps ordinary searches working', async () => {
    const { page, fixture, navigate, params } = await setup();
    await vi.waitFor(() => expect(page.loading()).toBe(false));
    page.products.set([{ ...product('active'), vendor: 'Taller Norte' }]);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const search = root.querySelector<HTMLInputElement>('#products-filter-query')!;
    const panel = () => root.querySelector('#catalog-filter-panel');
    const type = (value: string) => {
      search.value = value;
      search.dispatchEvent(new Event('input', { bubbles: true }));
      fixture.detectChanges();
    };

    type('categoria');
    expect(search.getAttribute('aria-expanded')).toBe('true');
    expect([...panel()!.querySelectorAll('[role="option"]')].map(option => option.textContent?.trim()))
      .toEqual(['Categoría']);
    panel()!.querySelector<HTMLButtonElement>('[role="option"]')!.click();
    fixture.detectChanges();
    expect(panel()?.getAttribute('aria-label')).toBe('Categoría');
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { q: null, page: null } }));

    type('SKU-123');
    expect(search.getAttribute('aria-expanded')).toBe('false');
    expect(panel()).toBeNull();
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { q: 'SKU-123', page: null } }));

    type('prove');
    panel()!.querySelector<HTMLButtonElement>('[role="option"]')!.click();
    fixture.detectChanges();
    expect(panel()?.getAttribute('role')).toBe('dialog');
    const checkbox = panel()!.querySelector<HTMLInputElement>('ds-checkbox input[type="checkbox"]')!;
    expect(checkbox.checked).toBe(false);
    const label = checkbox.closest('label')!;
    expect(label.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))).toBe(false);
    label.click();
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { vendor: ['Taller Norte'], page: null } }));
    params.next(convertToParamMap({ vendor: ['Taller Norte'] }));
    fixture.detectChanges();
    expect(checkbox.checked).toBe(true);
    checkbox.click();
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { vendor: null, page: null } }));
  });

  it('hides archived products and optional columns from the view options', async () => {
    const { page, params, navigate, fixture } = await setup();
    await vi.waitFor(() => expect(page.loading()).toBe(false));
    page.products.set([product('active'), { ...product('archived'), status: 'ARCHIVED' }]);
    params.next(convertToParamMap({ hideArchived: '1', hideColumns: 'channels', columns: 'categoria,estado' }));
    fixture.detectChanges();

    const view = fixture.nativeElement as HTMLElement;
    expect(page.visibleProducts().map(item => item.id)).toEqual(['active']);
    const mobileLinks = view.querySelectorAll('#products-header-more a[role="menuitem"]');
    expect(Array.from(mobileLinks, link => link.textContent?.trim())).toEqual(['Importar catálogo', 'Inventario']);
    const headings = view.querySelectorAll('.products-table thead th');
    expect([...headings].slice(1).map(cell => cell.textContent?.trim()))
      .toEqual(['Producto', 'Categoría', 'Estado', 'Inventario', 'Tipo de producto', 'Proveedor', 'Precio']);
    expect(view.textContent).not.toMatch(/\d+ resultados? de \d+/);
    view.querySelector<HTMLButtonElement>('button[aria-label="Mover Categoría"]')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({
      queryParams: { columns: 'status,category,inventory,channels,kind,vendor,created,updated' },
    }));
    const visibility = view.querySelector<HTMLButtonElement>('button[aria-label="Mostrar columna Canales"]')!;
    expect(visibility.getAttribute('aria-pressed')).toBe('false');
    visibility.click();
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { hideColumns: null, showColumns: null } }));

    params.next(convertToParamMap({ status: 'archived', hideArchived: '1' }));
    expect(page.visibleProducts().map(item => item.id)).toEqual(['archived']);
  });

  it('rewrites saved product views with English filter keys and values', async () => {
    const key = 'agopify.catalog.views.filter-migration-test';
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (name: string) => storage.get(name) ?? null,
      setItem: (name: string, value: string) => storage.set(name, value),
    });
    localStorage.setItem(key, JSON.stringify([{ id: 'view-1', name: 'Mi catálogo', params: {
      tipo: 'servicios', estado: 'borrador', etiqueta: ['Citas', 'Online'],
    } }]));
    try {
      const { page } = await setup();
      expect(page.savedViews()[0]?.params).toEqual({ kind: 'services', status: 'draft', tag: ['Citas', 'Online'] });
      expect(JSON.parse(localStorage.getItem(key)!)[0].params).toEqual(page.savedViews()[0].params);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('combines brand, counted stock and absence of channel publications from URL filters', async () => {
    const { page, params } = await setup();
    await vi.waitFor(() => expect(page.loading()).toBe(false));
    const stocked = { ...product('available'), brand: ' Andina ', stockUnlimited: false, stockQty: 2, isPublishedOnStore: false };
    page.products.set([
      stocked,
      { ...stocked, id: 'empty', stockQty: 0 },
      { ...stocked, id: 'unlimited', stockUnlimited: true },
      { ...stocked, id: 'web', isPublishedOnStore: true },
      { ...stocked, id: 'instagram', channelListings: [{ channel: 'INSTAGRAM', isPublished: true }] },
      { ...stocked, id: 'other', brand: 'Otra' },
    ]);
    params.next(convertToParamMap({ brand: 'Andina', inventory: 'in-stock', publication: 'no-channels' }));
    expect(page.visibleProducts().map(item => item.id)).toEqual(['available']);
    expect(page.activeListFilters().map(filter => filter.key)).toEqual(['inventory', 'publication', 'brand']);
  });

  it('finds sold-out physical items from their enabled variants without misclassifying services or sets', () => {
    const soldOut = { ...product('empty'), stockUnlimited: false, stockQty: 0 };
    const variantProduct = { ...product('variants'), stockQty: 0, variants: [
      { priceCents: 10000, stockQty: 3, isAvailable: true },
      { priceCents: 10000, stockQty: 20, isAvailable: false },
    ] };
    const set = { ...soldOut, id: 'set', components: [{ id: 'recipe', componentId: 'empty', quantity: 1, component: { id: 'empty', name: 'Piece', handle: 'empty', sku: null } }] };
    const service = { ...soldOut, id: 'service', kind: 'SERVICE' as const };
    expect(catalogStock(variantProduct)).toBe(3);
    expect(catalogStock(set)).toBeNull();
    expect(catalogStock(service)).toBeNull();
    expect(filterCatalog([soldOut, variantProduct, set, service], { ...state, inventory: 'sold-out' }).map(item => item.id)).toEqual(['empty']);
  });

  it('opens the sold-out quick view and clears inventory filters without retaining a stale page or query', async () => {
    const { page, params, navigate, fixture } = await setup();
    page.products.set([{ ...product('empty'), stockUnlimited: false, stockQty: 0 }, product('unlimited')]);
    page.showCatalogAttention('inventory', 'sold-out');
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: expect.objectContaining({ inventory: 'sold-out', page: null, q: null, kind: null }) }));
    params.next(convertToParamMap({ inventory: 'sold-out', page: '99' }));
    fixture.detectChanges();
    expect(page.visibleProducts().map(item => item.id)).toEqual(['empty']);
    expect(page.stockLabel(page.visibleProducts()[0])).toBe('Agotado');
    expect(page.availabilityLabel(page.visibleProducts()[0])).toBe('Sin stock');
    page.clearListFilters();
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: expect.objectContaining({ inventory: null, page: null }) }));
  });

  it('searches accented names and variant SKUs across the complete catalog, then combines filters and ordering', () => {
    const first = { ...product('a'), name: 'Botín Ámbar', brand: 'Cuero', isPublishedOnStore: true };
    const second = { ...product('b'), name: 'Botín 2', isAvailable: false, variants: [{ sku: 'TALLA-38', priceCents: 10000, isAvailable: true, stockQty: 1 }] };
    expect(filterCatalog([first, second], { ...state, query: 'botin cuero' }).map(p => p.id)).toEqual(['a']);
    expect(filterCatalog([first, second], { ...state, query: 'talla-38' }).map(p => p.id)).toEqual(['b']);
    expect(filterCatalog([first, second], { ...state, status: 'available', publication: 'published' }).map(p => p.id)).toEqual(['a']);
    expect(filterCatalog([first, second], state).map(p => p.id)).toEqual(['b', 'a']);
  });

  it('combines catalog facets, accepts multiple values per facet and sorts tracked stock', () => {
    const first = { ...product('a'), vendor: 'Taller Norte', tags: ['Hogar'], stockUnlimited: false, stockQty: 3 };
    const second = { ...product('b'), vendor: 'Taller Sur', tags: ['Hogar'], stockUnlimited: false, stockQty: 0 };
    const third = { ...product('c'), vendor: 'Taller Sur', tags: ['Accesorios'], stockUnlimited: false, stockQty: 5 };
    const untracked = { ...product('d'), vendor: 'Taller Sur', tags: ['Hogar'], stockUnlimited: true };
    const facetState: CatalogListState = {
      ...state, sort: 'stock-desc', facets: { vendor: ['Taller Norte', 'Taller Sur'], tag: ['Hogar'] },
    };
    expect(filterCatalog([second, untracked, third, first], facetState).map(item => item.id)).toEqual(['a', 'b', 'd']);
  });

  it('exports safe public fields without digital fulfillment URLs or spreadsheet formulas', () => {
    const csv = catalogCsv([{ ...product('a'), name: '=HYPERLINK("bad")', sku: '\t=1+1', digitalAccessUrl: 'https://private.example.test/access', digitalInstructions: 'Private access instructions' }]);
    expect(csv).toContain("'=");
    expect(csv).toContain("'\t=1+1");
    expect(csv).not.toContain('private.example');
    expect(csv).not.toContain('Private access');
    expect(csv).toContain('100.00');
  });

  async function setup(reply = vi.fn(async () => ({ text: '', status: '' }))) {
    const store = { get: vi.fn<() => Promise<StoreSettingsView>>().mockRejectedValue(new Error('Tienda no disponible')) };
    const params = new BehaviorSubject(convertToParamMap({ page: '99', pageSize: '25' }));
    const navigate = vi.fn(async () => true);
    const api = {
      list: async () => [],
      listCollections: async () => [],
      categories: async () => [],
      categoryById: vi.fn(),
      getContentPolicy: vi.fn<() => Promise<ProductContentPolicy | null>>(),
      updateContentPolicy: vi.fn<() => Promise<ProductContentPolicy | null>>(),
      getById: vi.fn<(id: string) => Promise<ProductDto>>(),
      create: vi.fn(async (_payload: CreateProductPayload) => product('saved')),
      update: vi.fn(async (id: string, payload: UpdateProductPayload) => ({ ...product(id), status: payload.status ?? 'ACTIVE' })),
    };
    TestBed.configureTestingModule({ imports: [ProductsPage], providers: [
      { provide: CatalogApiService, useValue: api },
      { provide: StoreApiService, useValue: store },
      { provide: ConsoleAssistantApiService, useValue: { reply } },
      { provide: AuthApiService, useValue: { isManager: () => true, getTenantId: () => 'filter-migration-test' } },
      { provide: IntegrationsStateService, useValue: { isActive: () => true } },
      { provide: DsConfirmService, useValue: { confirm: async () => true } },
      { provide: ActivatedRoute, useValue: { queryParamMap: params } },
      { provide: Router, useValue: { navigate } },
    ] });
    const fixture = TestBed.createComponent(ProductsPage); fixture.detectChanges(); await fixture.whenStable();
    return { page: fixture.componentInstance, fixture, params, navigate, api, store };
  }

  it('shows the storefront link only for a publicly available store and a published product', async () => {
    const { page, fixture, store } = await setup();
    const item = { ...product('visible'), isPublishedOnStore: true };
    const url = 'https://demo.example.test';
    for (const [status, publiclyAvailable, visible] of [
      ['DRAFT', false, false],
      ['PUBLISHED', false, false],
      ['PUBLISHED', true, true],
    ] as const) {
      store.get.mockResolvedValue({ url, storefront: { status }, availability: { public: publiclyAvailable } } as StoreSettingsView);
      page.openEdit(item);
      await flushFocus();
      page.products.set([item]);
      fixture.detectChanges();
      expect(page.editedProductUrl()).toBe(visible ? url + '/producto/visible' : null);
    }
  });

  it('keeps the storefront action visible while refreshing the store after saving a product', async () => {
    const { page, fixture, api, store } = await setup();
    const item = { ...product('visible'), isPublishedOnStore: true };
    const url = 'https://demo.example.test';
    const settings = { url, storefront: { status: 'PUBLISHED' }, availability: { public: true } } as StoreSettingsView;
    store.get.mockResolvedValue(settings);
    page.openEdit(item);
    await flushFocus();
    page.products.set([item]);
    fixture.detectChanges();
    expect(page.editedProductUrl()).toBe(url + '/producto/visible');

    let resolveStore!: (settings: StoreSettingsView) => void;
    store.get.mockImplementationOnce(() => new Promise(resolve => { resolveStore = resolve; }));
    api.update.mockResolvedValueOnce({ ...item, handle: 'nuevo-enlace' });
    page.productForm.controls.handle.setValue('nuevo-enlace');
    await page.saveProduct();
    fixture.detectChanges();

    const header = fixture.nativeElement.querySelector('.publish-header') as HTMLElement;
    expect(api.update).toHaveBeenCalledOnce();
    expect(page.editedProductUrl()).toBe(url + '/producto/nuevo-enlace');
    expect(header.querySelector('a[aria-label^="Ver en tienda"]')?.getAttribute('href')).toBe(url + '/producto/nuevo-enlace');
    expect(header.querySelector('ds-button[label="Agregar producto"]')).toBeNull();
    resolveStore(settings);
    await flushFocus();
    expect(page.editedProductUrl()).toBe(url + '/producto/nuevo-enlace');
  });

  it('applies the last external value only after pending product edits are resolved', async () => {
    const { page, fixture, api } = await setup();
    const original = product('synced');
    const policy: ProductContentPolicy = {
      sourceName: 'Tienda externa', sourceVersion: '2026-10-06', lastSyncedAt: '2026-10-06', defaultMode: 'preserve',
      fields: [{ field: 'name', mode: 'inherit', sourceAvailable: true, sourceValue: 'Título externo', archivedLocalAvailable: false }],
    };
    api.getContentPolicy.mockResolvedValue(policy);
    api.updateContentPolicy.mockResolvedValue(policy);
    api.getById.mockResolvedValue({ ...original, name: 'Título externo' });
    page.openEdit(original);
    await page.openContentPolicy();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Título externo');
    page.productForm.controls.name.markAsDirty();
    await page.setContentFieldMode('name', 'source');
    expect(api.updateContentPolicy).not.toHaveBeenCalled();
    page.openEdit(original);
    await page.openContentPolicy();
    await page.setContentFieldMode('name', 'source');
    expect(api.updateContentPolicy).toHaveBeenCalledWith(original.id, {
      field: 'name', mode: 'source', productVersion: original.updatedAt, sourceVersion: policy.sourceVersion,
    });
    expect(page.productForm.controls.name.value).toBe('Título externo');
  });

  it('stages channel changes, supports cancel, and applies only after confirmation', async () => {
    const { page, fixture } = await setup();
    page.openCreate();
    fixture.detectChanges();

    const root: HTMLElement = fixture.nativeElement;
    const manage = root.querySelector<HTMLButtonElement>('button[aria-label="Gestionar publicación"]')!;
    expect(manage.disabled).toBe(true);
    expect(root.textContent).toContain('Sin publicar');

    page.productForm.controls.status.setValue('ACTIVE');
    fixture.detectChanges();
    expect(manage.disabled).toBe(false);
    manage.click();
    fixture.detectChanges();
    const modalButton = (name: string) =>
      Array.from(root.querySelectorAll<HTMLButtonElement>('dialog button')).find(button => button.textContent?.trim() === name)!;
    const whatsapp = () => Array.from(root.querySelectorAll<HTMLInputElement>('dialog input[type="checkbox"]'))
      .find(input => input.labels?.[0]?.textContent?.trim() === 'WhatsApp')!;
    expect(modalButton('Aplicar').disabled).toBe(true);
    whatsapp().click();
    fixture.detectChanges();
    expect(page.productForm.controls.channelWhatsapp.value).toBe(false);
    modalButton('Cancelar').click();
    fixture.detectChanges();
    expect(page.editorPending()).toBe(false);

    manage.click();
    fixture.detectChanges();
    expect(whatsapp().checked).toBe(false);
    whatsapp().click();
    fixture.detectChanges();
    modalButton('Aplicar').click();
    fixture.detectChanges();
    expect(page.editorPending()).toBe(true);
    expect(root.querySelector('aside p[aria-live="polite"]')?.textContent).toBe('WhatsApp');

    page.productForm.controls.status.setValue('DRAFT');
    fixture.detectChanges();
    expect(manage.disabled).toBe(true);
    expect(page.productForm.controls.channelWhatsapp.value).toBe(true);
    expect(root.querySelector('aside p[aria-live="polite"]')?.textContent).toBe('Sin publicar');
  });

  it('calculates gross margin from the selling price and cost, including sales below cost', async () => {
    const { page } = await setup();
    page.openCreate();
    page.productForm.patchValue({ price: 80, cost: 100, currency: 'PEN' });
    expect(page.priceMargin()).toEqual({ profit: page.formatPrice(-2000, 'PEN'), margin: '-25%' });
    page.productForm.controls.price.setValue(0);
    expect(page.priceMargin()).toBeNull();
  });

  it('groups optional pricing fields in the creation editor', async () => {
    const { page, fixture } = await setup();
    page.openCreate();
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const price = root.querySelector<HTMLInputElement>('input[formcontrolname="price"]');
    const cost = root.querySelector<HTMLInputElement>('input[formcontrolname="cost"]');
    const disclosure = cost?.closest('details');
    expect(price?.closest('details')).toBeNull();
    expect(disclosure?.open).toBe(false);
    const summary = disclosure!.querySelector('summary')!;
    expect(summary.textContent).toContain('Precios adicionales');
    summary.focus();
    summary.click();
    expect(disclosure?.open).toBe(true);
    expect(document.activeElement).toBe(summary);
    expect(disclosure?.querySelector('input[formcontrolname="compareAtPrice"]')).not.toBeNull();
    expect(disclosure?.querySelector('input[formcontrolname="taxable"]')).not.toBeNull();
    summary.click();
    expect(disclosure?.open).toBe(false);
    expect(document.activeElement).toBe(summary);
  });

  it('toggles stock tracking and adjusts the tracked quantity without losing it', async () => {
    const { page, fixture } = await setup();
    page.openCreate();
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const tracking = root.querySelector<HTMLInputElement>('input[aria-label="Seguimiento de inventario"]')!;
    const quantity = root.querySelector<HTMLElement>('#product-stock-quantity')!;
    const add = root.querySelector<HTMLButtonElement>('button[aria-label="Sumar una unidad"]')!;
    const subtract = root.querySelector<HTMLButtonElement>('button[aria-label="Restar una unidad"]')!;

    if (!tracking.checked) tracking.click();
    fixture.detectChanges();
    expect(quantity.hidden).toBe(false);
    expect(subtract.disabled).toBe(true);
    add.click();
    fixture.detectChanges();
    expect(page.productForm.controls.stockQty.value).toBe(1);
    expect(page.editorPending()).toBe(true);

    tracking.click();
    fixture.detectChanges();
    expect(quantity.hidden).toBe(true);
    expect(page.productForm.controls.stockUnlimited.value).toBe(true);
    tracking.click();
    fixture.detectChanges();
    expect(page.productForm.controls.stockQty.value).toBe(1);
    subtract.click();
    fixture.detectChanges();
    expect(page.productForm.controls.stockQty.value).toBe(0);
  });

  it('shows the search preview before editing and updates it with the SEO title', async () => {
    const { page, fixture } = await setup();
    page.openEdit(product('mochila'));
    fixture.detectChanges();

    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent).toContain('/producto/mochila');
    expect(root.querySelector('input[formControlName="seoTitle"]')).toBeNull();
    Array.from(root.querySelectorAll('button')).find(button => button.textContent?.trim() === 'Editar SEO')!.click();
    fixture.detectChanges();
    const title = root.querySelector<HTMLInputElement>('input[formControlName="seoTitle"]')!;
    title.value = 'Mochila de lona';
    title.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(root.querySelector('ds-form-section[title="Vista previa en buscadores"]')?.textContent).toContain('Mochila de lona');
  });

  it('previews formatted text safely and applies an assistant draft only on request', async () => {
    const reply = vi.fn(async () => ({ text: 'Descripción sugerida', status: '' }));
    const { fixture, page } = await setup(reply);
    page.openCreate();
    page.productForm.controls.name.setValue('Mochila de lona');
    page.setDescriptionContent('<!--agopify:rich-text-->' + '## Material\n- **Lona**\n- <img src=x>\n- [Ficha](/products/mochila)\n- ~~Anterior~~\n- [Inválido](javascript:ejemplo)');
    fixture.detectChanges();
    const preview = fixture.nativeElement.querySelector('ds-rich-editor [role="textbox"]') as HTMLElement;
    expect(preview.querySelector('h3')?.textContent).toBe('Material');
    expect(preview.querySelector('li strong')?.textContent).toBe('Lona');
    expect(preview.querySelector('img')).toBeNull();
    expect(preview.querySelector('a')?.getAttribute('href')).toBe('/products/mochila');
    expect(preview.querySelectorAll('a')).toHaveLength(1);
    expect(preview.querySelector('s')?.textContent).toBe('Anterior');
    expect(preview.textContent).toContain('<img src=x>');

    const buttons = Array.from(fixture.nativeElement.querySelectorAll('ds-rich-editor button')) as HTMLButtonElement[];
    buttons.find(button => button.getAttribute('aria-label') === 'HTML')!.click();
    fixture.detectChanges();
    const source = fixture.nativeElement.querySelector('ds-rich-editor textarea') as HTMLTextAreaElement;
    source.value = '<p><u>Texto editado</u></p>';
    source.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    const back = Array.from(fixture.nativeElement.querySelectorAll('ds-rich-editor button')) as HTMLButtonElement[];
    back.find(button => button.getAttribute('aria-label') === 'Edición visual')!.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('ds-rich-editor [role="textbox"] u')?.textContent).toBe('Texto editado');

    const existing = page.productForm.controls.descriptionFull.value;
    const root: HTMLElement = fixture.nativeElement;
    const generateToolbar = root.querySelector<HTMLButtonElement>('ds-rich-editor button[aria-label="Generar texto"]')!;
    generateToolbar.click();
    fixture.detectChanges();
    expect(generateToolbar.getAttribute('aria-expanded')).toBe('true');
    expect(root.querySelector('ds-rich-editor dialog')).toBeNull();
    const prompt = root.querySelector<HTMLTextAreaElement>('ds-rich-editor #product-description-instruction')!;
    const generate = root.querySelector<HTMLButtonElement>('.description-assistant__generate')!;
    expect(generate.disabled).toBe(true);
    prompt.value = 'Lona con dos bolsillos';
    prompt.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    expect(generate.disabled).toBe(false);
    generate.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(reply).toHaveBeenCalledWith(expect.stringContaining('Lona con dos bolsillos'), [], 'products');
    expect(page.productForm.controls.descriptionFull.value).toBe(existing);
    Array.from(root.querySelectorAll<HTMLButtonElement>('ds-rich-editor button')).find(button => button.textContent?.trim() === 'Usar texto')!.click();
    fixture.detectChanges();
    expect(page.productForm.controls.descriptionFull.value).toBe('Descripción sugerida');
    expect(page.descriptionSuggestionOpen()).toBe(false);
  });

  it('shows the block format at the caret and offers all heading levels and a quote', async () => {
    const { page, fixture } = await setup();
    page.openCreate();
    page.setDescriptionContent('<!--agopify:html--><h4>Detalles</h4><blockquote>Una cita</blockquote>');
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const editor = root.querySelector<HTMLElement>('ds-rich-editor [contenteditable]')!;
    const menu = root.querySelector<HTMLElement>('ds-rich-editor #rich-description-block-style')!;
    const trigger = menu.previousElementSibling as HTMLButtonElement;
    expect([...menu.querySelectorAll('button')].map(option => option.textContent?.trim())).toEqual([
      'Párrafo', 'Encabezado 1', 'Encabezado 2', 'Encabezado 3', 'Encabezado 4',
      'Encabezado 5', 'Encabezado 6', 'Cita en bloque',
    ]);
    const selection = document.getSelection()!;
    for (const [tag, label] of [['h4', 'Encabezado 4'], ['blockquote', 'Cita en bloque']]) {
      selection.collapse(editor.querySelector(tag)!.firstChild, 0);
      editor.dispatchEvent(new Event('keyup'));
      fixture.detectChanges();
      expect(trigger.getAttribute('aria-label')).toBe('Estilo de párrafo: ' + label);
      expect(menu.querySelector('[aria-current="true"]')?.getAttribute('data-format')).toBe(tag);
    }
  });

  it('uses editor panels to browse categories and toggle their metafields without submitting', async () => {
    const { page, fixture, api } = await setup();
    const parent = { id: 'clothing', name: 'Ropa', kind: 'PRODUCT' as const, parentId: null, path: [], attributes: [], hasChildren: true };
    const child = {
      ...parent, id: 'shirts', name: 'Camisas', parentId: parent.id, hasChildren: false,
      attributes: [{ key: 'color', name: 'Color', required: true, values: ['Azul', 'Verde'] }],
    };
    api.categoryById.mockResolvedValue(child);
    page.openCreate();
    page.categories.set([parent, child]);
    fixture.detectChanges();
    const view = fixture.nativeElement as HTMLElement;
    const setupPanel = (id: string) => {
      const panel = view.querySelector<HTMLElement>('#' + id)!;
      const trigger = panel.previousElementSibling as HTMLButtonElement;
      const search = panel.querySelector<HTMLInputElement>('input[type="search"]')!;
      let open = false;
      panel.showPopover = () => { open = true; };
      panel.hidePopover = () => { open = false; };
      const matches = panel.matches.bind(panel);
      vi.spyOn(panel, 'matches').mockImplementation(selector => selector === ':popover-open' ? open : matches(selector));
      vi.spyOn(search, 'getClientRects').mockReturnValue({ length: 1 } as DOMRectList);
      trigger.click();
      fixture.detectChanges();
      expect(document.activeElement).toBe(search);
      return { panel, trigger, search };
    };

    const categories = setupPanel('product-category');
    categories.panel.querySelector<HTMLButtonElement>('button[aria-label="Ver subcategorías de Ropa"]')!.click();
    fixture.detectChanges();
    const shirts = [...categories.panel.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Camisas')!;
    shirts.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(page.categoryId()).toBe(child.id);
    expect(categories.trigger.getAttribute('aria-expanded')).toBe('false');

    const color = setupPanel('product-attribute-color');
    color.panel.querySelector<HTMLButtonElement>('button[aria-pressed="false"]')!.click();
    fixture.detectChanges();
    expect(page.attributeValues()['color']).toEqual(['Azul']);
    expect(color.trigger.getAttribute('aria-expanded')).toBe('true');
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    color.search.dispatchEvent(enter);
    expect(enter.defaultPrevented).toBe(true);
    color.search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(color.trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(color.trigger);
  });

  it('adds, edits and removes product metafields in the product draft', async () => {
    const { page, fixture, api } = await setup();
    page.openEdit({ ...product('mochila'), metafields: [{ namespace: 'catalog', key: 'material', value: 'Lona' }] });
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const section = [...root.querySelectorAll('ds-form-section')]
      .find(item => item.querySelector('h2')?.textContent === 'Metacampos del producto')!;
    const add = section.querySelector<HTMLButtonElement>('button')!;
    expect(section.querySelector<HTMLInputElement>('input')?.value).toBe('material');

    add.focus();
    add.click();
    fixture.detectChanges();
    const dialog = root.querySelector<HTMLDialogElement>('dialog[aria-labelledby="product-metafield-title"]')!;
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(root.contains(dialog)).toBe(false);
    expect(document.activeElement).toBe(add);
    expect(page.productMetafields()).toHaveLength(1);

    add.click();
    fixture.detectChanges();
    const form = root.querySelector<HTMLFormElement>('dialog[aria-labelledby="product-metafield-title"] form')!;
    const [key, value] = form.querySelectorAll('input');
    key.value = '!!!';
    value.value = 'Limpiar con un paño';
    const submit = () => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    submit();
    fixture.detectChanges();
    expect(form.querySelector('[role="alert"]')).not.toBeNull();
    key.value = 'Guía de cuidado';
    submit();
    fixture.detectChanges();
    expect(page.productMetafields()).toEqual([
      { namespace: 'catalog', key: 'material', value: 'Lona' },
      { key: 'guia_de_cuidado', value: 'Limpiar con un paño' },
    ]);

    const updatedValue = section.querySelectorAll('input')[3];
    updatedValue.value = 'Lavar a mano';
    updatedValue.dispatchEvent(new Event('input', { bubbles: true }));
    section.querySelector<HTMLButtonElement>('button[aria-label="Quitar metacampo material"]')!.click();
    expect(page.productMetafields()).toEqual([{ key: 'guia_de_cuidado', value: 'Lavar a mano' }]);
    expect(page.editorPending()).toBe(true);
    expect(api.update).not.toHaveBeenCalled();
  });

  it('selects visible rows without opening the editor and keeps failures selected after an archive', async () => {
    const { page, fixture, params, api } = await setup();
    await vi.waitFor(() => expect(page.loading()).toBe(false));
    expect(page.loadFailed()).toBe(false);
    const first = product('first');
    const second = product('second');
    page.products.set([first, second]);
    fixture.detectChanges();
    const home = fixture.nativeElement as HTMLElement;
    const checkboxes = home.querySelectorAll<HTMLInputElement>('input[data-index-selection]');
    expect(checkboxes).toHaveLength(3);
    const [all, row] = Array.from(checkboxes);
    row.click();
    fixture.detectChanges();
    expect(page.editorOpen()).toBe(false);
    expect(all.indeterminate).toBe(true);
    all.click();
    fixture.detectChanges();
    expect(all.checked).toBe(true);

    api.update.mockImplementation(async (id, payload) => {
      if (id === second.id) throw new Error('unavailable');
      return { ...first, status: payload.status ?? 'ACTIVE' };
    });
    await page.changeSelectedStatus('ARCHIVED');
    expect(api.update).toHaveBeenCalledWith(first.id, { status: 'ARCHIVED', expectedUpdatedAt: first.updatedAt });
    expect(page.products().find(item => item.id === first.id)?.status).toBe('ARCHIVED');
    expect(page.selectedProducts().map(item => item.id)).toEqual([second.id]);
    expect(page.errorMessage()).toContain('No se pudo actualizar 1 producto');

    params.next(convertToParamMap({ q: 'second' }));
    expect(page.selectedProducts()).toHaveLength(0);
  });

  it('shows only the selected rows and restores the page when the selection is cleared', async () => {
    const { page, fixture, navigate } = await setup();
    await vi.waitFor(() => expect(page.loading()).toBe(false));
    page.products.set([product('first'), product('second')]);
    page.selectProduct('first', true);
    fixture.detectChanges();

    const root: HTMLElement = fixture.nativeElement;
    const toggle = root.querySelector<HTMLInputElement>('input[aria-label="Mostrar todos los seleccionados"]')!;
    toggle.click();
    fixture.detectChanges();
    expect(page.visibleProducts().map(item => item.id)).toEqual(['first']);
    expect(page.selectedProducts().map(item => item.id)).toEqual(['first']);
    expect(navigate).not.toHaveBeenCalled();

    page.selectProduct('first', false);
    fixture.detectChanges();
    expect(page.visibleProducts()).toHaveLength(2);
    expect(page.showOnlySelected()).toBe(false);
    expect(root.contains(toggle)).toBe(false);
  });

  it('adds selected channels only to active products and retains failed rows', async () => {
    const { page, api } = await setup();
    await vi.waitFor(() => expect(page.loading()).toBe(false));
    const first = { ...product('first'), isPublishedOnStore: true };
    const second = product('second');
    const draft = { ...product('draft'), status: 'DRAFT' as const };
    page.products.set([first, second, draft]);
    page.selectVisibleProducts(true);
    api.update.mockImplementation(async (id, payload) => {
      if (id === second.id) throw new Error('unavailable');
      return { ...first, channelListings: payload.channelListings };
    });

    page.openBulkPublication();
    page.toggleBulkPublicationChannel('INSTAGRAM', true);
    await page.publishSelectedProducts();

    expect(api.update).toHaveBeenCalledTimes(2);
    expect(api.update).toHaveBeenCalledWith(first.id, {
      expectedUpdatedAt: first.updatedAt,
      channelListings: [
        { channel: 'WHATSAPP', isPublished: false },
        { channel: 'INSTAGRAM', isPublished: true },
        { channel: 'STORE', isPublished: true },
      ],
    });
    expect(page.channelFlags(page.products()[0])).toEqual({ whatsapp: false, instagram: true, store: true });
    expect(page.selectedProducts().map(item => item.id)).toEqual([second.id]);
    expect(page.errorMessage()).toContain('No se pudo actualizar 1 producto');
  });

  it('retires only the requested channel and preserves existing collection memberships', async () => {
    const { page, api } = await setup();
    await vi.waitFor(() => expect(page.loading()).toBe(false));
    const item = {
      ...product('item'), isPublishedOnStore: true, collectionIds: ['existing'],
      channelListings: [
        { channel: 'STORE' as const, isPublished: true },
        { channel: 'INSTAGRAM' as const, isPublished: true },
      ],
    };
    page.collections.set([{ id: 'new', handle: 'new', title: 'Nueva colección', isPublished: false, sortOrder: 0 }]);
    page.products.set([item]);
    api.update.mockImplementation(async (_id, payload) => ({ ...item, ...payload, status: 'ACTIVE' }) as ProductDto);
    page.selectVisibleProducts(true);
    page.openBulkPublication(true);
    page.toggleBulkPublicationChannel('INSTAGRAM', true);
    await page.publishSelectedProducts();
    expect(page.channelFlags(page.products()[0])).toEqual({ whatsapp: false, instagram: false, store: true });

    page.selectVisibleProducts(true);
    page.openBulkOrganization('collectionIds', 'add');
    page.bulkOrganizationValue.set('new');
    await page.applyBulkOrganization();
    expect(api.update).toHaveBeenLastCalledWith(item.id, {
      collectionIds: ['existing', 'new'], expectedUpdatedAt: item.updatedAt,
    });
  });

  it('opens a blank product from the editing menu and saves it as a new record', async () => {
    const { page, api, fixture } = await setup();
    const original = product('original');
    page.openEdit(original);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const action = [...root.querySelectorAll<HTMLButtonElement>('#product-editor-more [role="menuitem"]')]
      .find(button => button.textContent?.trim() === 'Agregar producto')!;
    action.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(page.editingId()).toBeNull();
    expect(page.productForm.getRawValue()).toMatchObject({
      name: '', handle: '', status: 'DRAFT', channelStore: false, channelWhatsapp: false, channelInstagram: false,
    });
    expect(api.create).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(root.querySelector('input[formControlName="name"]'));
    page.productForm.patchValue({ name: 'Producto nuevo', handle: 'nuevo', descriptionShort: 'Descripción del producto nuevo', price: 25 });
    await page.saveProduct();
    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ name: 'Producto nuevo', status: 'DRAFT' }));
    expect(api.update).not.toHaveBeenCalled();
  });

  it('keeps the current draft when creating another product is canceled', async () => {
    const { page } = await setup();
    const confirm = vi.spyOn(TestBed.inject(DsConfirmService), 'confirm')
      .mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    page.openEdit(product('original'));
    page.productForm.controls.name.setValue('Nombre editado');
    page.productForm.controls.name.markAsDirty();
    await page.createAfterEditing();
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ cancelLabel: 'Seguir editando' }));
    expect(page.editingId()).toBe('original');
    expect(page.productForm.controls.name.value).toBe('Nombre editado');
    await page.createAfterEditing();
    expect(page.editingId()).toBeNull();
    expect(page.productForm.controls.name.value).toBe('');
  });

  it('duplicates a published product as an unpublished draft with a distinct handle', async () => {
    const { page, api } = await setup();
    await vi.waitFor(() => expect(page.loading()).toBe(false));
    const original = { ...product('original'), sku: 'ORIGINAL', isPublishedOnStore: true };
    page.products.set([original, product('original-copia')]);
    page.openEdit(original);
    page.duplicateEditedProduct();

    expect(page.editingId()).toBeNull();
    expect(page.editorPending()).toBe(true);
    expect(page.productForm.getRawValue()).toMatchObject({
      handle: 'original-copia-2', sku: '', status: 'DRAFT',
      channelStore: false, channelWhatsapp: false, channelInstagram: false,
    });
    expect(api.create).not.toHaveBeenCalled();
    expect(api.update).not.toHaveBeenCalled();
  });

  it('opens a digital draft from the onboarding link', async () => {
    const { page, params } = await setup();
    params.next(convertToParamMap({ nuevo: 'digital' }));
    expect(page.editorOpen()).toBe(true);
    expect(page.productForm.controls.kind.value).toBe('DIGITAL');
    expect(page.productForm.controls.status.value).toBe('DRAFT');
  });

  it('activates selected drafts from the selection toolbar', async () => {
    const { page, fixture, api } = await setup();
    await vi.waitFor(() => expect(page.loading()).toBe(false));
    const draft = { ...product('draft'), status: 'DRAFT' as const, isAvailable: false };
    page.products.set([draft]);
    page.selectVisibleProducts(true);
    fixture.detectChanges();
    const buttons = fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>;
    const activate = Array.from(buttons).find(button => button.textContent?.trim() === 'Activar productos')!;
    activate.click();
    await vi.waitFor(() => expect(page.products()[0].status).toBe('ACTIVE'));
    expect(api.update).toHaveBeenCalledWith(draft.id, { status: 'ACTIVE', expectedUpdatedAt: draft.updatedAt });
  });

  it('locks native editor controls during save and preserves the draft after failure', async () => {
    const { page, fixture, api } = await setup();
    page.openCreate(); page.productForm.patchValue({ name: 'Producto de prueba', handle: 'producto-prueba', descriptionShort: 'Descripción del producto de prueba', price: 100 });
    let reject!: (error: Error) => void;
    api.create.mockImplementationOnce(() => new Promise((_resolve, fail) => { reject = fail; }));
    const saving = page.saveProduct(); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('fieldset').disabled).toBe(true);
    expect(fixture.nativeElement.querySelector('[formControlName="name"]').matches(':disabled')).toBe(true);
    expect(fixture.nativeElement.querySelector('[formControlName="status"]').matches(':disabled')).toBe(true);
    await page.saveProduct(); page.closeEditor();
    expect(api.create).toHaveBeenCalledTimes(1); expect(page.editorOpen()).toBe(true);
    reject(new Error('offline')); await saving; fixture.detectChanges();
    expect(page.productForm.controls.name.value).toBe('Producto de prueba');
    expect(page.editorOpen()).toBe(true);
    expect(fixture.nativeElement.querySelector('fieldset').disabled).toBe(false);
    expect(page.errorMessage()).toBeTruthy();
  });

  it('keeps status bindings and prevents saving or closing during image upload', async () => {
    const { page, fixture, api } = await setup();
    page.openCreate(); fixture.detectChanges();
    const status = fixture.nativeElement.querySelector('[formControlName="status"]') as HTMLSelectElement;
    expect(status.value).toBe('DRAFT');
    status.value = 'ACTIVE';
    status.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(page.productForm.controls.status.value).toBe('ACTIVE');
    expect(page.productForm.dirty).toBe(true);
    page.uploading.set(true); await page.saveProduct(); page.closeEditor();
    expect(api.create).not.toHaveBeenCalled(); expect(page.editorOpen()).toBe(true);
  });

  it('adds a catalog photo once and opens the inspector for the cover at index zero', async () => {
    const { page, fixture } = await setup();
    await vi.waitFor(() => expect(page.loading()).toBe(false));
    const photo = { id: 'photo', url: 'https://example.test/photo.webp', kind: 'image', alt: 'Cerámica', caption: null, sortOrder: 0 };
    page.products.set([{ ...product('one'), media: [photo] }, { ...product('two'), media: [photo] }]);
    page.openCreate();
    page.openMediaLibrary();
    page.mediaLibrarySearch.set('ceramica');
    expect(page.mediaLibrary()).toHaveLength(1);
    page.toggleLibraryPhoto(photo.url, true);
    page.mediaLibrarySearch.set('sin coincidencias');
    expect(page.mediaLibrary()).toHaveLength(0);
    page.applyLibraryPhotos();
    expect(page.media()).toEqual([{ url: photo.url, kind: 'image', alt: 'Cerámica', caption: '' }]);
    page.openMediaLibrary();
    expect(page.mediaLibrary()).toHaveLength(0);
    page.mediaLibrarySelection.set(null);
    page.selectMedia(0);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('input[aria-label="Texto alternativo"]').value).toBe('Cerámica');
  });

  it('shows a drop target while reordering media and clears it after moving the image', async () => {
    const { page } = await setup();
    page.media.set([
      { url: 'https://assets.example.test/one.webp', kind: 'image', alt: '', caption: '' },
      { url: 'https://assets.example.test/two.webp', kind: 'image', alt: '', caption: '' },
    ]);
    page.mediaDraggingIndex.set(0);
    page.onMediaDragOver({ preventDefault() {} } as DragEvent, 1);
    expect(page.mediaDropTargetIndex()).toBe(1);
    page.onMediaDrop(1, { preventDefault() {}, dataTransfer: { getData: () => '0' } } as unknown as DragEvent);
    expect(page.media().map((item) => item.url)).toEqual([
      'https://assets.example.test/two.webp',
      'https://assets.example.test/one.webp',
    ]);
    expect(page.mediaDraggingIndex()).toBeNull();
    expect(page.mediaDropTargetIndex()).toBeNull();
  });

  it('keeps unsaved products open when going back and directs focus to Save', async () => {
    const { page, fixture } = await setup();
    const original = product('pending');
    page.products.set([original]);
    page.openEdit(original);
    page.productForm.controls.name.markAsDirty();
    page.productForm.controls.name.setValue('Nombre pendiente');
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const back = root.querySelector<HTMLButtonElement>('button[aria-label="Volver a productos"]')!;
    const save = root.querySelector<HTMLButtonElement>('ds-save-bar button[type="submit"]');
    back.click();
    fixture.detectChanges();
    expect(page.editorOpen()).toBe(true);
    expect(page.productForm.controls.name.value).toBe('Nombre pendiente');
    expect(document.activeElement).toBe(save);
    expect(page.canLeaveEditor()).toBe(false);
    page.discardEditorChanges();
    fixture.detectChanges();
    expect(page.canLeaveEditor()).toBe(true);
    back.click();
    expect(page.editorOpen()).toBe(false);
  });

  it('shows a top contextual save bar only when dirty and discard restores the loaded product', async () => {
    const { page, fixture } = await setup();
    const saved = product('p-1');
    saved.name = 'Nombre guardado';
    page.products.set([saved]);
    page.openEdit(saved);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('ds-save-bar')).toBeNull();
    const header = fixture.nativeElement.querySelector('ds-page-header') as HTMLElement;
    expect(header?.textContent ?? '').toContain('Productos');
    expect(header?.querySelector('ds-menu [role="menuitem"][data-danger]')?.textContent).toContain('Eliminar producto');
    expect(fixture.nativeElement.querySelector('.ds-page-header__back')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.publish-danger')).toBeNull();
    page.productForm.controls.name.setValue('Nombre editado');
    page.productForm.controls.name.markAsDirty();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.publish-frame__overlay')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('ds-page-header')).toBeTruthy();
    const bar = fixture.nativeElement.querySelector('.publish-frame__save.ds-save-bar--capsule') as HTMLElement | null;
    expect(bar).toBeTruthy();
    expect(bar?.classList.contains('ds-save-bar--top')).toBe(true);
    expect(bar?.textContent).toContain('Cambios sin guardar');
    expect(bar?.textContent).toContain('Descartar');
    expect(bar?.textContent).toContain('Guardar');
    page.discardEditorChanges();
    fixture.detectChanges();
    expect(page.productForm.controls.name.value).toBe('Nombre guardado');
    expect(page.editorPending()).toBe(false);
    expect(page.editorOpen()).toBe(true);
    expect(fixture.nativeElement.querySelector('ds-save-bar')).toBeNull();
    expect(fixture.nativeElement.querySelector('.publish-frame__overlay')).toBeTruthy();
  });

  it('connects the mobile save controls to the product form and disables them while saving', async () => {
    const { page, fixture } = await setup();
    const original = product('mobile');
    page.products.set([original]);
    page.openEdit(original);
    page.productForm.controls.name.setValue('Nombre editado');
    page.productForm.controls.name.markAsDirty();
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const actions = root.querySelector<HTMLElement>('.publish-frame__mobile-save')!;
    const discard = actions.querySelector<HTMLButtonElement>('button[aria-label="Descartar cambios"]')!;
    const save = actions.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(save.form?.id).toBe('product-form');
    expect(save.disabled).toBe(false);

    page.saving.set(true);
    fixture.detectChanges();
    expect(actions.getAttribute('aria-busy')).toBe('true');
    expect(save.getAttribute('aria-label')).toBe('Guardando cambios');
    expect(save.disabled).toBe(true);
    expect(discard.disabled).toBe(true);

    page.saving.set(false);
    fixture.detectChanges();
    discard.click();
    fixture.detectChanges();
    expect(page.productForm.controls.name.value).toBe(original.name);
    expect(root.querySelector('.publish-frame__mobile-save')).toBeNull();
  });

  it('keeps the editor open after saving and uses the saved version for the next update', async () => {
    const { page, fixture, api } = await setup();
    const original = product('p-1');
    const saved = { ...original, name: 'Nombre actualizado', updatedAt: '2026-10-06' };
    api.update.mockResolvedValueOnce(saved);
    await flushFocus();
    page.products.set([original]);
    page.openEdit(original);

    page.productForm.controls.name.setValue(saved.name);
    page.productForm.controls.name.markAsDirty();
    await page.saveProduct();
    fixture.detectChanges();

    expect(page.editorOpen()).toBe(true);
    expect(page.editingId()).toBe(original.id);
    expect(page.editorPending()).toBe(false);
    expect(page.products()).toEqual([saved]);
    expect(fixture.nativeElement.querySelector('ds-save-bar')).toBeNull();

    page.productForm.controls.name.setValue('Otro nombre');
    page.productForm.controls.name.markAsDirty();
    page.discardEditorChanges();
    expect(page.productForm.controls.name.value).toBe(saved.name);

    page.productForm.controls.name.setValue('Segundo cambio');
    page.productForm.controls.name.markAsDirty();
    await page.saveProduct();
    expect(api.update).toHaveBeenLastCalledWith(original.id, expect.objectContaining({
      name: 'Segundo cambio',
      expectedUpdatedAt: saved.updatedAt,
    }));
  });

  it('explains invalid required fields and focuses the next missing value, including the generated address', async () => {
    const { page, fixture } = await setup();
    page.openCreate(); fixture.detectChanges();
    await page.saveProduct();
    await fixture.whenStable(); fixture.detectChanges();
    await flushFocus();
    fixture.detectChanges();
    expect(page.errorMessage()).toContain('Revisa los datos');
    expect(fixture.nativeElement.querySelector('#product-name-error').textContent).toContain('2 caracteres');
    expect(document.activeElement?.getAttribute('formControlName')).toBe('name');
    page.productForm.patchValue({ name: 'Producto válido', descriptionShort: 'Descripción suficiente', price: 10, handle: '---' });
    fixture.detectChanges();
    await page.saveProduct();
    fixture.detectChanges();
    await flushFocus();
    fixture.detectChanges();
    expect(page.readinessReady()).toBe(false);
    expect(page.showHandle()).toBe(true);
    expect(page.editorFieldError('handle')).toContain('2 letras o números');
    expect(document.activeElement?.getAttribute('formControlName')).toBe('handle');
    page.productForm.controls.handle.setValue('producto-valido'); fixture.detectChanges();
    expect(page.readinessReady()).toBe(true);
    expect(page.pendingFields()).toBe(0);
    expect(page.errorMessage()).toBeNull();
    expect(page.editorFieldError('handle')).toBeNull();
    expect(page.editorTitle()).toBe('Producto válido');
  });

  it('requires a secure digital access link and focuses the access field', async () => {
    const { page, fixture } = await setup();
    page.openCreate();
    page.productForm.patchValue({ kind: 'DIGITAL', name: 'Guía digital', handle: 'guia', descriptionShort: 'Guía para descargar', price: 20, digitalAccessUrl: 'http://example.test/guia' });
    fixture.detectChanges();
    await page.saveProduct(); fixture.detectChanges();
    await flushFocus();
    fixture.detectChanges();
    expect(page.editorFieldError('access')).toContain('HTTPS');
    expect(document.activeElement?.getAttribute('formControlName')).toBe('digitalAccessUrl');
    page.productForm.controls.digitalAccessUrl.setValue('https://example.test/guia'); fixture.detectChanges();
    expect(page.readinessReady()).toBe(true);
    expect(page.editorFieldError('access')).toBeNull();
    page.focusEditorField('access');
    await flushFocus();
    expect(document.activeElement?.getAttribute('formControlName')).toBe('digitalAccessUrl');
  });

  it('clamps a stale page after filtering or removal, and resets paging when editing a filter', async () => {
    const { page, params, navigate } = await setup();
    page.products.set(Array.from({ length: 61 }, (_, i) => product(`p-${i}`)));
    expect(page.currentPage()).toBe(3); expect(page.visibleProducts()).toHaveLength(11);
    page.products.set([product('only')]);
    expect(page.currentPage()).toBe(1); expect(page.listStart()).toBe(1); expect(page.listEnd()).toBe(1);
    page.setListFilter('q', 'no existe');
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { q: 'no existe', page: null }, replaceUrl: true }));
    params.next(convertToParamMap({ q: 'no existe', page: '99' }));
    expect(page.visibleProducts()).toEqual([]); expect(page.listStart()).toBe(0);
  });

  it('expands visible groups and applies a group price only to its combinations', async () => {
    const { page } = await setup();
    page.openCreate();
    page.toggleVariants(true);
    page.updateAxis(0, { name: 'Color', values: 'Negro, Blanco' });
    page.addAxis();
    page.updateAxis(1, { name: 'Talla', values: 'S, M' });
    page.generateVariants();

    expect(page.variantGroupsOpen().size).toBe(0);
    page.toggleAllVariantGroups();
    expect(page.allVariantGroupsOpen()).toBe(true);
    page.toggleAllVariantGroups();
    expect(page.variantGroupsOpen().size).toBe(0);

    const group = page.variantGroups().find(group => group.key === 'Negro')!;
    const input = document.createElement('input');
    input.value = '12,5';
    page.commitVariantPrice(group.indexes, input, group.price);
    expect(input.value).toBe('12,50');
    expect(page.variantDrafts().filter(variant => variant.price === 12.5)).toHaveLength(2);
    expect(group.indexes.every(index => !page.variantDrafts()[index].priceInherited)).toBe(true);
  });

  it('regroups by any option without modifying prices, stock, identity or photos, including rows on later pages', async () => {
    const { page } = await setup();
    page.openCreate(); page.toggleVariants(true);
    page.updateAxis(0, { name: 'Color', values: 'Negro, Blanco' }); page.addAxis();
    page.updateAxis(1, { name: 'Talla', values: Array.from({ length: 20 }, (_, i) => String(i + 30)).join(',') }); page.generateVariants();
    expect(page.variantDrafts()).toHaveLength(40);
    page.updateVariant(0, { id: 'saved', price: 125, priceInherited: false, stockQty: 4, expectedStockQty: 4 });
    page.variantPhotoTarget.set({ indexes: [0], label: 'Negro / 30' }); page.selectVariantPhoto('https://assets.example.test/negro.webp');
    const before = page.variantDrafts().map(v => ({ ...v }));
    page.setVariantGroup('Talla'); expect(page.variantGroups()[0].key).toBe('30');
    expect(page.variantDrafts()).toEqual(before);
    page.setVariantGroup('Color'); page.variantPage.set(1);
    const white = page.variantGroups().find(group => group.key === 'Blanco')!;
    expect(white.total).toBe(20); expect(white.rows).toHaveLength(15);
    page.variantPhotoTarget.set({ indexes: white.indexes, label: 'Blanco' }); page.selectVariantPhoto('https://assets.example.test/blanco.webp');
    expect(page.variantDrafts().slice(20).every(v => v.imageUrl?.endsWith('blanco.webp'))).toBe(true);
    expect(page.variantDrafts()[0]).toMatchObject({ id: 'saved', price: 125, stockQty: 4, imageUrl: 'https://assets.example.test/negro.webp' });
    page.updateAxisValue(0, 0, 'Negro intenso'); page.generateVariants();
    expect(page.variantDrafts()[0]).toMatchObject({ id: 'saved', price: 125, stockQty: 4, imageUrl: 'https://assets.example.test/negro.webp' });
    page.updateAxis(0, { name: 'Acabado' }); page.generateVariants();
    expect(page.variantDrafts()[0]).toMatchObject({ id: 'saved', price: 125, stockQty: 4 });
  });
});

describe('product shipping editor', () => {
  afterEach(() => { TestBed.resetTestingModule(); });
  function setup() {
    const pack = { id: 'box', name: 'Caja', lengthMm: 220, widthMm: 137, heightMm: 42, weightGrams: 100, isDefault: true };
    const api = { list: vi.fn(async () => []), categories: vi.fn(async () => []), listCollections: vi.fn(async () => []), shippingPackages: vi.fn(async () => [pack]), saveShippingPackage: vi.fn(async () => pack), removeShippingPackage: vi.fn(async () => ({})), update: vi.fn(async () => product('p')) };
    TestBed.configureTestingModule({ imports: [ProductsPage], providers: [
      { provide: CatalogApiService, useValue: api }, { provide: IntegrationsStateService, useValue: { isActive: () => true } },
      { provide: AuthApiService, useValue: { isManager: () => true } }, { provide: DsConfirmService, useValue: { confirm: async () => true } },
      { provide: ActivatedRoute, useValue: { queryParamMap: of(convertToParamMap({})) } }, { provide: Router, useValue: { navigate: async () => true } },
    ] });
    const page = TestBed.createComponent(ProductsPage).componentInstance;
    return { page, api, pack };
  }
  it('hydrates package and origin and resets them for a new product', () => {
    const {page} = setup(); page.openEdit({...product('p'), shippingPackageId:'box', countryOfOrigin:'PE'});
    expect(page.productForm.controls.shippingPackageId.value).toBe('box');
    expect(page.productForm.controls.countryOfOrigin.value).toBe('PE');
    page.openCreate(); expect(page.productForm.controls.shippingPackageId.value).toBe(''); expect(page.productForm.controls.countryOfOrigin.value).toBe('');
  });
  it('converts package dimensions to millimetres and mass to grams and selects the saved package', async () => {
    const {page, api} = setup(); page.openShippingPackage();
    page.shippingPackageForm.setValue({name:'Caja',length:22,width:13.7,height:4.2,weight:0.1,isDefault:true});
    await page.saveShippingPackage();
    expect(api.saveShippingPackage).toHaveBeenCalledWith({name:'Caja',lengthMm:220,widthMm:137,heightMm:42,weightGrams:100,isDefault:true}, undefined);
    expect(page.productForm.controls.shippingPackageId.value).toBe('box');
    expect(page.productForm.dirty).toBe(true);
  });
  it('keeps the package form open on API failure without losing input', async () => {
    const {page, api} = setup(); api.saveShippingPackage.mockRejectedValueOnce(new Error('offline'));
    page.openShippingPackage(); page.shippingPackageForm.setValue({name:'Caja',length:22,width:13.7,height:4.2,weight:0.1,isDefault:false});
    await page.saveShippingPackage(); expect(page.shippingPackageDialog()).toBe('create'); expect(page.shippingPackageForm.controls.name.value).toBe('Caja'); expect(page.shippingPackageError()).toBeTruthy(); expect(page.shippingPackageBusy()).toBe(false);
  });
});
