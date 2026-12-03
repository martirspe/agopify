import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';
import { DsConfirmService } from '@agopify/ui';
import { CatalogApiService, type CreateProductPayload, type ProductDto, type UpdateProductPayload } from '../../core/api/catalog-api.service';
import { IntegrationsStateService } from '../../core/integrations/integrations-state.service';
import { AuthApiService } from '../../core/auth/auth-api.service';
import { ProductsPage } from './products.page';
import { catalogCsv, catalogStock, filterCatalog, type CatalogListState } from './catalog-list';

const product = (id: string): ProductDto => ({
  id, handle: id, name: `Producto ${id}`, descriptionShort: 'Descripción para comprar este producto', descriptionFull: null, categories: [],
  basePriceCents: 10000, currency: 'PEN', kind: 'PRODUCT', durationMinutes: null, serviceMode: null, digitalAccessUrl: null, digitalInstructions: null,
  status: 'ACTIVE', isAvailable: true, stockUnlimited: true, stockQty: null, isPublishedOnStore: false, compareAtPriceCents: null, brand: null, sku: null,
  line: null, details: null, variants: [], media: [], components: [], createdAt: '2026-10-05', updatedAt: '2026-10-05',
});

const flushFocus = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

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
    expect(fixture.nativeElement.querySelector('[formControlName="channelStore"]')).not.toBeNull();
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
  const state: CatalogListState = { kind: 'todos', query: '', status: 'todos', publication: 'todos', sort: 'nombre', page: 1, pageSize: 25 };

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

  it('hides archived products and optional columns from the view options', async () => {
    const { page, params, navigate, fixture } = await setup();
    await vi.waitFor(() => expect(page.loading()).toBe(false));
    page.products.set([product('active'), { ...product('archived'), status: 'ARCHIVED' }]);
    params.next(convertToParamMap({ ocultarArchivados: '1', ocultarColumnas: 'canales', columnas: 'categoria,estado' }));
    fixture.detectChanges();

    const view = fixture.nativeElement as HTMLElement;
    expect(page.visibleProducts().map(item => item.id)).toEqual(['active']);
    const heading = view.querySelector('.catalog-index-grid[aria-hidden="true"]')!;
    expect([...heading.querySelectorAll('span')].map(cell => cell.textContent?.trim())).toEqual(['Producto', 'Categoría', 'Estado', 'Inventario', 'Precio']);
    expect(view.textContent).not.toMatch(/\d+ resultados? de \d+/);
    view.querySelector<HTMLButtonElement>('button[aria-label="Mover Categoría"]')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { columnas: 'estado,categoria,inventario,canales' } }));
    const visibility = view.querySelector<HTMLButtonElement>('button[aria-label="Mostrar columna Canales"]')!;
    expect(visibility.getAttribute('aria-pressed')).toBe('false');
    visibility.click();
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { ocultarColumnas: null } }));

    params.next(convertToParamMap({ estado: 'archivado', ocultarArchivados: '1' }));
    expect(page.visibleProducts().map(item => item.id)).toEqual(['archived']);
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
    expect(filterCatalog([soldOut, variantProduct, set, service], { ...state, inventory: 'agotados' }).map(item => item.id)).toEqual(['empty']);
  });

  it('opens the sold-out quick view and clears inventory filters without retaining a stale page or query', async () => {
    const { page, params, navigate, fixture } = await setup();
    page.products.set([{ ...product('empty'), stockUnlimited: false, stockQty: 0 }, product('unlimited')]);
    page.showCatalogAttention('inventario', 'agotados');
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: expect.objectContaining({ inventario: 'agotados', pagina: null, q: null, tipo: null }) }));
    params.next(convertToParamMap({ inventario: 'agotados', pagina: '99' }));
    fixture.detectChanges();
    expect(page.visibleProducts().map(item => item.id)).toEqual(['empty']);
    expect(page.stockLabel(page.visibleProducts()[0])).toBe('Agotado');
    expect(page.availabilityLabel(page.visibleProducts()[0])).toBe('Sin stock');
    page.clearListFilters();
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: expect.objectContaining({ inventario: null, pagina: null }) }));
  });

  it('searches accented names and variant SKUs across the complete catalog, then combines filters and ordering', () => {
    const first = { ...product('a'), name: 'Botín Ámbar', brand: 'Cuero', isPublishedOnStore: true };
    const second = { ...product('b'), name: 'Botín 2', isAvailable: false, variants: [{ sku: 'TALLA-38', priceCents: 10000, isAvailable: true, stockQty: 1 }] };
    expect(filterCatalog([first, second], { ...state, query: 'botin cuero' }).map(p => p.id)).toEqual(['a']);
    expect(filterCatalog([first, second], { ...state, query: 'talla-38' }).map(p => p.id)).toEqual(['b']);
    expect(filterCatalog([first, second], { ...state, status: 'disponibles', publication: 'visibles' }).map(p => p.id)).toEqual(['a']);
    expect(filterCatalog([first, second], state).map(p => p.id)).toEqual(['b', 'a']);
  });

  it('exports safe public fields without digital fulfillment URLs or spreadsheet formulas', () => {
    const csv = catalogCsv([{ ...product('a'), name: '=HYPERLINK("bad")', sku: '\t=1+1', digitalAccessUrl: 'https://private.example.test/access', digitalInstructions: 'Private access instructions' }]);
    expect(csv).toContain("'=");
    expect(csv).toContain("'\t=1+1");
    expect(csv).not.toContain('private.example');
    expect(csv).not.toContain('Private access');
    expect(csv).toContain('100.00');
  });

  async function setup() {
    const params = new BehaviorSubject(convertToParamMap({ pagina: '99', porPagina: '25' }));
    const navigate = vi.fn(async () => true);
    const api = {
      list: async () => [],
      listCollections: async () => [],
      categories: async () => [],
      create: vi.fn(async (_payload: CreateProductPayload) => product('saved')),
      update: vi.fn(async (id: string, payload: UpdateProductPayload) => ({ ...product(id), status: payload.status ?? 'ACTIVE' })),
    };
    TestBed.configureTestingModule({ imports: [ProductsPage], providers: [
      { provide: CatalogApiService, useValue: api },
      { provide: AuthApiService, useValue: { isManager: () => true } },
      { provide: IntegrationsStateService, useValue: { isActive: () => true } },
      { provide: DsConfirmService, useValue: { confirm: async () => true } },
      { provide: ActivatedRoute, useValue: { queryParamMap: params } },
      { provide: Router, useValue: { navigate } },
    ] });
    const fixture = TestBed.createComponent(ProductsPage); fixture.detectChanges(); await fixture.whenStable();
    return { page: fixture.componentInstance, fixture, params, navigate, api };
  }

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
    expect(fixture.nativeElement.querySelector('.publish-danger')?.textContent).toContain('Eliminar producto');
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
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { q: 'no existe', pagina: null }, replaceUrl: true }));
    params.next(convertToParamMap({ q: 'no existe', pagina: '99' }));
    expect(page.visibleProducts()).toEqual([]); expect(page.listStart()).toBe(0);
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
