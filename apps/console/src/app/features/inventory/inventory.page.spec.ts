import { DsToastService } from '@agopify/ui';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { CatalogApiService, type InventoryRow } from '../../core/api/catalog-api.service';
import { InventoryPage } from './inventory.page';

const rows: InventoryRow[] = [
  { productId: 'shirt', variantId: 'small', name: 'Camisa', option: 'S', sku: 'CAM-S', imageUrl: 'https://images.example.test/shirt.jpg', stockUnlimited: false, stockQty: 2, usedInSets: 1 },
  { productId: 'bag', variantId: null, name: 'Bolso', option: null, sku: 'BOL', imageUrl: null, stockUnlimited: false, stockQty: 9, usedInSets: 0 },
  { productId: 'gift', variantId: null, name: 'Regalo', option: null, sku: null, imageUrl: null, stockUnlimited: true, stockQty: null, usedInSets: 0 },
];

beforeEach(() => vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} })));
afterEach(() => { TestBed.resetTestingModule(); vi.unstubAllGlobals(); });

async function setup(initial: Record<string, string> = {}, fail = false) {
  const params = new BehaviorSubject(convertToParamMap(initial));
  const api = {
    inventory: vi.fn(async (): Promise<InventoryRow[]> => { if (fail) throw new Error('offline'); return rows; }),
    updateInventory: vi.fn(async (_items: unknown): Promise<InventoryRow[]> => rows),
  };
  TestBed.configureTestingModule({ imports: [InventoryPage], providers: [
    provideRouter([]),
    { provide: ActivatedRoute, useValue: { queryParamMap: params, snapshot: { queryParamMap: params.value } } },
    { provide: CatalogApiService, useValue: api },
  ] });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(InventoryPage);
  fixture.detectChanges(); await fixture.whenStable();
  await vi.waitFor(() => expect(fixture.componentInstance.loading()).toBe(false)); fixture.detectChanges();
  return { fixture, page: fixture.componentInstance, api, params, navigate };
}

describe('inventory editing and recovery', () => {
  it('offers the current page and enables selection export only after selecting rows', async () => {
    const { fixture, page } = await setup();
    const view = fixture.nativeElement as HTMLElement;
    const trigger = view.querySelector<HTMLButtonElement>('button[aria-controls="inventory-header-actions"]')!;
    expect(trigger.getAttribute('aria-label')).toBe('Más acciones');
    expect(trigger.textContent?.trim()).toBe('');
    trigger.click();
    fixture.detectChanges();
    view.querySelector<HTMLButtonElement>('#inventory-header-actions button[role="menuitem"]')!.click();
    fixture.detectChanges();
    const options = view.querySelectorAll<HTMLInputElement>('dialog input[type="radio"]');
    expect(options[0].checked).toBe(true);
    expect(options[1].disabled).toBe(false);
    expect(options[2].disabled).toBe(true);
    page.exportOpen.set(false);
    page.selectRow(rows[0], true);
    page.openExport();
    fixture.detectChanges();
    const selected = view.querySelectorAll<HTMLInputElement>('dialog input[type="radio"]')[2];
    selected.click();
    expect(selected.disabled).toBe(false);
    expect(page.exportScope()).toBe('selected');
  });

  it('previews an absolute quantity and stages only selected stock-controlled rows before saving', async () => {
    const { fixture, page, api } = await setup();
    const view = fixture.nativeElement as HTMLElement;
    const selectAll = view.querySelector<HTMLInputElement>('input[aria-label^="Seleccionar registros con stock"]')!;
    selectAll.click();
    fixture.detectChanges();
    expect(view.querySelector<HTMLInputElement>('input[aria-label^="Stock ilimitado, no seleccionable"]')?.disabled).toBe(true);
    expect(page.selectedRows().map(row => row.productId)).toEqual(['bag', 'shirt']);
    const action = [...view.querySelectorAll('button')].find(button => button.textContent?.includes('Fijar stock disponible'))!;
    action.click();
    fixture.detectChanges();
    const dialog = view.querySelector('dialog')!;
    const input = dialog.querySelector<HTMLInputElement>('input[type="number"]')!;
    input.value = '10';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    const preview = dialog.querySelector('[aria-label="Vista previa del ajuste"]')!;
    expect(preview.textContent).toMatch(/Bolso\s*9\s*→\s*pasa a\s*10/);
    expect(preview.textContent).toMatch(/Camisa · S\s*2\s*→\s*pasa a\s*10/);
    expect(page.pendingCount()).toBe(0);
    dialog.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(page.pendingCount()).toBe(2);
    expect(api.updateInventory).not.toHaveBeenCalled();
    const dock = fixture.nativeElement.querySelector('ds-save-bar') as HTMLElement;
    expect(dock.textContent).toContain('2 cambios pendientes');
    const save = dock.querySelector<HTMLButtonElement>('button.ds-button--primary')!;
    save.click();
    await fixture.whenStable();
    expect(api.updateInventory).toHaveBeenCalledWith([
      { productId: 'shirt', variantId: 'small', stockQty: 10 },
      { productId: 'bag', stockQty: 10 },
    ]);
  });

  it('rejects invalid bulk quantities and drops the selection when the visible page changes', async () => {
    const { page, params, api } = await setup();
    page.selectPage(true);
    page.openBulkStock();
    for (const quantity of ['', '1.5', '-1', '100001']) {
      page.bulkStockQty.set(quantity);
      page.stageBulkStock();
      expect(page.pendingCount()).toBe(0);
    }
    page.setQty(rows[1], '7');
    params.next(convertToParamMap({ stock: 'low' }));
    expect(page.bulkStockOpen()).toBe(false);
    expect(page.selectedRows()).toHaveLength(0);
    expect(page.draft(rows[1]).qty).toBe('7');
    expect(api.updateInventory).not.toHaveBeenCalled();
  });

  it('sorts saved quantities and SKU in both directions, keeping unlimited stock last and drafts stable', async () => {
    const { page, params, navigate } = await setup({ sort: 'available' });
    expect(page.visible().map(row => row.productId)).toEqual(['shirt', 'bag', 'gift']);
    page.setQty(rows[0], '99');
    expect(page.visible()[0].productId).toBe('shirt');
    params.next(convertToParamMap({ sort: 'available', direction: 'desc' }));
    expect(page.visible().map(row => row.productId)).toEqual(['bag', 'shirt', 'gift']);
    params.next(convertToParamMap({ sort: 'sku', direction: 'desc' }));
    expect(page.visible().map(row => row.productId)).toEqual(['shirt', 'bag', 'gift']);
    page.setSort('product');
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { sort: null, page: null }, queryParamsHandling: 'merge' }));
    page.setDirection('asc');
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { direction: null, page: null } }));
    expect(page.draft(rows[0]).qty).toBe('99');
  });

  it('restores column visibility, preserves hidden drafts and makes hidden validation errors reachable', async () => {
    const { page, fixture, params, navigate } = await setup({ hideColumns: 'sku,available,desconocida' });
    expect(fixture.nativeElement.querySelector('[id="stock-shirt:small"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('tbody').textContent).not.toContain('CAM-S');
    page.setQty(rows[0], ''); page.showInvalidRow();
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { q: null, stock: null, sort: null, direction: null, hideColumns: 'sku', page: 1 } }));
    params.next(convertToParamMap({ hideColumns: 'sku' })); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[id="stock-shirt:small"]').getAttribute('aria-invalid')).toBe('true');
    page.toggleColumn('sku');
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { hideColumns: null } }));
    page.resetView();
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { sort: null, direction: null, hideColumns: null, columns: null, page: null }, queryParamsHandling: 'merge' }));
    expect(page.pendingCount()).toBe(1);
  });

  it('moves inventory columns in both the heading and the rows and preserves their visibility', async () => {
    const { fixture, page, params, navigate } = await setup({ columns: 'available,sku,sku,desconocida', hideColumns: 'unlimited' });
    const element = fixture.nativeElement as HTMLElement;
    const labels = () => [...element.querySelectorAll('table thead th')].map(cell => cell.textContent?.trim()).filter(Boolean);
    expect(labels()).toEqual(['Imagen', 'Producto', 'Disponible', 'SKU']);
    const shirt = [...element.querySelectorAll('tbody tr')].find(row => row.querySelector('[id="stock-shirt:small"]'))!;
    const stockInput = shirt.querySelector('[id="stock-shirt:small"]')!;
    const sku = [...shirt.querySelectorAll('td')].find(cell => cell.textContent === 'CAM-S')!;
    expect(stockInput.compareDocumentPosition(sku) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    element.querySelector<HTMLButtonElement>('button[aria-label="Mover Disponible"]')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { columns: null }, queryParamsHandling: 'merge' }));
    params.next(convertToParamMap({ hideColumns: 'unlimited' }));
    fixture.detectChanges();
    expect(labels()).toEqual(['Imagen', 'Producto', 'SKU', 'Disponible']);
    expect(sku.compareDocumentPosition(stockInput) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(page.columnVisible('unlimited')).toBe(false);
    const visibility = element.querySelector<HTMLButtonElement>('button[aria-label="Mostrar columna Stock ilimitado"]')!;
    expect(visibility.getAttribute('aria-pressed')).toBe('false');
    visibility.click();
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { hideColumns: null }, queryParamsHandling: 'merge' }));
  });

  it('previews a drag from the column label and changes the order only on release', async () => {
    const { fixture, navigate } = await setup();
    const element = fixture.nativeElement as HTMLElement;
    const source = element.querySelector<HTMLButtonElement>('button[aria-label="Mostrar columna SKU"]')!;
    const destination = element.querySelector('[data-catalog-column="unlimited"]')!;
    expect(element.querySelectorAll('.console-catalog-view__grip')).toHaveLength(3);
    expect(element.querySelector('button[aria-label="Bajar SKU"]')).toBeNull();
    source.setPointerCapture = vi.fn();
    const original = Object.getOwnPropertyDescriptor(document, 'elementFromPoint');
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => destination });
    try {
      source.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, isPrimary: true, pointerId: 1 }));
      source.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, isPrimary: true, pointerId: 1, clientY: 20 }));
      fixture.detectChanges();
      expect(element.querySelector('.console-catalog-view__drag-preview')?.textContent).toContain('SKU');
      expect(navigate).not.toHaveBeenCalled();
      source.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, isPrimary: true, pointerId: 1, clientY: 20 }));
      source.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
      expect(navigate).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({
        queryParams: { columns: 'available,unlimited,sku' },
        queryParamsHandling: 'merge',
      }));
    } finally {
      if (original) Object.defineProperty(document, 'elementFromPoint', original);
      else Reflect.deleteProperty(document, 'elementFromPoint');
    }
  });
  it('paginates matching records, restores URL settings and bounds invalid pages', async () => {
    const { page, fixture, params, navigate } = await setup({ page: '99', pageSize: '25' });
    const many = Array.from({ length: 61 }, (_, index) => ({ ...rows[1], productId: `product-${index}`, name: `Producto ${index}` }));
    page.rows.set(many); fixture.detectChanges();
    expect(page.currentPage()).toBe(3);
    expect(page.pagedRows()).toHaveLength(11);
    expect(fixture.nativeElement.querySelector('nav[aria-label="Páginas del inventario"]').textContent).toContain('51–61 de 61');
    expect(fixture.nativeElement.querySelector('[aria-label="Página siguiente"]').disabled).toBe(true);
    page.setPage(4); expect(navigate).not.toHaveBeenCalled();
    page.setPage(2);
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { page: 2 }, queryParamsHandling: 'merge' }));
    page.setPageSize('50');
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { pageSize: 50, page: null } }));
    params.next(convertToParamMap({ pageSize: '50', page: '2' })); fixture.detectChanges();
    expect(page.pagedRows()).toHaveLength(11);
    expect(page.pageStart()).toBe(51);
    params.next(convertToParamMap({ pageSize: 'invalid', page: '-1' })); fixture.detectChanges();
    expect(page.pageSize()).toBe(25); expect(page.currentPage()).toBe(1);
    expect(page.pagedRows()).toHaveLength(25);
    page.rows.set(many.slice(0, 4));
    expect(page.totalPages()).toBe(1);
  });

  it('keeps page size configurable when there is only one page of inventory', async () => {
    const { fixture, navigate } = await setup({ pageSize: '100' });
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('nav[aria-label="Páginas del inventario"]')).toBeNull();
    const pageSize = element.querySelector<HTMLSelectElement>('select[aria-label="Registros por página"]')!;
    expect(pageSize.value).toBe('100');
    pageSize.value = '25';
    pageSize.dispatchEvent(new Event('change', { bubbles: true }));
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { pageSize: null, page: null } }));
  });

  it('retains edits across pages, saves the full draft and locates errors on hidden pages', async () => {
    const { page, fixture, params, navigate, api } = await setup();
    const many = Array.from({ length: 30 }, (_, index) => ({ ...rows[1], productId: `product-${index}` }));
    page.rows.set(many); page.setQty(many[0], '5');
    params.next(convertToParamMap({ page: '2' })); fixture.detectChanges();
    page.setQty(many[29], '7');
    expect(page.pagedRows()).toHaveLength(5);
    expect(page.pendingCount()).toBe(2);
    await page.save();
    expect(api.updateInventory).toHaveBeenCalledWith([
      { productId: 'product-0', stockQty: 5 }, { productId: 'product-29', stockQty: 7 },
    ]);
    page.rows.set(many); page.setQty(many[29], '');
    params.next(convertToParamMap({ q: 'oculto' })); fixture.detectChanges();
    page.showInvalidRow();
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { q: null, stock: null, sort: null, direction: null, hideColumns: null, page: 2 } }));
    params.next(convertToParamMap({ page: '2' })); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[id="stock-product-29:"]').getAttribute('aria-invalid')).toBe('true');
  });
  it('shows the main photo and replaces failed images with the same fallback as products without a photo', async () => {
    const { fixture } = await setup();
    const image = fixture.nativeElement.querySelector('img') as HTMLImageElement;
    expect(image.getAttribute('src')).toBe(rows[0].imageUrl);
    expect(image.getAttribute('loading')).toBe('lazy');
    expect(image.alt).toBe('');
    image.dispatchEvent(new Event('error')); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('img')).toBeNull();
    expect(fixture.nativeElement.querySelector('tbody tr:first-child td:nth-child(2) ds-icon[name="image"]')).not.toBeNull();
  });
  it('restores URL filters and clears them without discarding hidden edits', async () => {
    const { fixture, page, params, navigate } = await setup({ q: 'CAM', stock: 'low' });
    expect(page.visible()).toEqual([rows[0]]);
    expect(fixture.nativeElement.textContent).not.toMatch(/\d+ resultados? de \d+/);
    page.setQty(rows[1], '5');
    expect(page.pendingCount()).toBe(1);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('incluidos los productos ocultos');
    page.setFilter('q', 'Bolso');
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { q: 'Bolso', page: null }, queryParamsHandling: 'merge' }));
    (fixture.nativeElement.querySelector('[aria-label="Quitar filtro de stock bajo"]') as HTMLButtonElement).click();
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { stock: null, page: null }, queryParamsHandling: 'merge' }));
    page.setQty(rows[1], ''); fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Corrige las cantidades marcadas antes de guardar');
    expect(fixture.nativeElement.textContent).toContain('Revisar cantidad');
    page.setQty(rows[1], '5');
    page.clearFilters();
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { q: null, stock: null, page: null }, queryParamsHandling: 'merge' }));
    params.next(convertToParamMap({})); fixture.detectChanges();
    expect(page.visible()).toHaveLength(3);
    expect(page.draft(rows[1]).qty).toBe('5');
  });

  it('shows inline errors and never silently converts invalid stock to zero or an integer', async () => {
    const { fixture, page, api } = await setup();
    for (const value of ['', '-1', '1.5', '9007199254740992']) {
      page.setQty(rows[0], value); await page.save(); fixture.detectChanges();
      expect(page.hasInvalidQty()).toBe(true);
      expect(api.updateInventory).not.toHaveBeenCalled();
      expect(fixture.nativeElement.querySelector('[id="stock-shirt:small"]').getAttribute('aria-invalid')).toBe('true');
      expect(fixture.nativeElement.textContent).toContain('Ingresa un número entero');
    }
    page.setQty(rows[0], '0'); await page.save();
    expect(api.updateInventory).toHaveBeenCalledWith([{ productId: 'shirt', variantId: 'small', stockQty: 0 }]);
  });

  it('locks inputs and discarding during saves, blocks duplicates and adopts the server result', async () => {
    const { fixture, page, api } = await setup();
    let resolve!: (value: InventoryRow[]) => void;
    api.updateInventory.mockImplementationOnce(() => new Promise(result => { resolve = result; }));
    page.setQty(rows[0], '4');
    const saving = page.save(); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[id="stock-shirt:small"]').disabled).toBe(true);
    page.setQty(rows[0], '8'); page.setUnlimited(rows[0], true); page.discard(); await page.save();
    expect(page.draft(rows[0])).toEqual({ unlimited: false, qty: '4' });
    expect(api.updateInventory).toHaveBeenCalledTimes(1);
    resolve([{ ...rows[0], stockQty: 4 }, ...rows.slice(1)]); await saving; fixture.detectChanges();
    expect(page.pendingCount()).toBe(0);
    expect(page.rows()[0].stockQty).toBe(4);
    await Promise.resolve();
    expect(TestBed.inject(DsToastService).politeAnnouncement()).toContain('Stock actualizado');
    page.setQty(page.rows()[0], '5'); fixture.detectChanges();
    expect(page.successMessage()).toBeNull();
  });

  it('preserves quantities and unlimited changes after a save failure and retries the same payload', async () => {
    const { fixture, page, api } = await setup();
    page.setQty(rows[0], '6'); page.setUnlimited(rows[1], true);
    api.updateInventory.mockRejectedValueOnce(new Error('offline'));
    await page.save(); fixture.detectChanges();
    expect(page.rows()).toEqual(rows);
    expect(page.pendingCount()).toBe(2);
    await Promise.resolve();
    expect(TestBed.inject(DsToastService).errorAnnouncement()).toContain('Tus cambios siguen disponibles');
    await page.save();
    expect(api.updateInventory).toHaveBeenLastCalledWith([
      { productId: 'shirt', variantId: 'small', stockQty: 6 }, { productId: 'bag', stockQty: null },
    ]);
  });

  it('keeps the low-stock filter tied to saved data until the save succeeds', async () => {
    const { page } = await setup({ stock: 'low' });
    page.setQty(rows[0], '8');
    expect(page.visible()).toEqual([rows[0]]);
    page.setUnlimited(rows[0], true);
    expect(page.changes()).toEqual([{ productId: 'shirt', variantId: 'small', stockQty: null }]);
    page.setUnlimited(rows[0], false);
    expect(page.draft(rows[0]).qty).toBe('8');
    page.discard(); expect(page.pendingCount()).toBe(0);
  });

  it('recovers failed loading and distinguishes empty inventory from no filter matches', async () => {
    const { fixture, page, api, params } = await setup({}, true);
    expect(fixture.nativeElement.textContent).toContain('No pudimos cargar el inventario');
    expect(fixture.nativeElement.querySelector('input')).toBeNull();
    api.inventory.mockResolvedValueOnce([]); await page.load(); fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Aún no hay productos con inventario');
    api.inventory.mockResolvedValueOnce(rows); await page.load();
    params.next(convertToParamMap({ q: 'inexistente' })); fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No hay coincidencias');
    expect(fixture.nativeElement.textContent).not.toContain('Aún no hay productos con inventario');
  });
});

