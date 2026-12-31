import { DsToastService } from '@agopify/ui';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { OrdersApiService, type OrderDto, type OrderListScope } from '../../core/api/orders-api.service';
import { AuthApiService } from '../../core/auth/auth-api.service';
import { TenantsApiService } from '../../core/api/tenants-api.service';
import { OrdersPage } from './orders.page';
import { orderCsv, readOrderList } from './order-list';

it('escapes CSV cells and keeps customer-provided spreadsheet formulas inert', () => {
  expect(orderCsv([['Cliente', 'Total'], ['  =2+2', 10], ['Comas, "comillas"', 20]])).toBe(
    '"Cliente","Total"\r\n"\'  =2+2","10"\r\n"Comas, ""comillas""","20"',
  );
});

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  TestBed.configureTestingModule({
    providers: [
      { provide: AuthApiService, useValue: { isManager: () => true } },
      { provide: TenantsApiService, useValue: { getMe: async () => ({ currency: 'PEN' }) } },
    ],
  });
});
afterEach(() => { TestBed.resetTestingModule(); vi.unstubAllGlobals(); });

describe('orders recovery', () => {
  it('does not invite creating an order when the list request failed, and retries', async () => {
    const api = {
      getPaymentProvider: async () => ({ mockMode: false }),
      listProducts: async () => [],
      list: vi.fn(async () => { throw new Error('unavailable'); return []; }),
    };
    TestBed.configureTestingModule({ imports: [OrdersPage], providers: [provideRouter([]), { provide: OrdersApiService, useValue: api }] });
    const fixture = TestBed.createComponent(OrdersPage);
    fixture.detectChanges(); await fixture.whenStable();
    await vi.waitFor(() => expect(fixture.componentInstance.loading()).toBe(false)); fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No pudimos cargar los pedidos');
    expect(fixture.nativeElement.textContent).not.toContain('No hay pedidos');
    expect((fixture.nativeElement.querySelector('header ds-button button') as HTMLButtonElement).disabled).toBe(true);
    api.list.mockResolvedValue([]);
    (fixture.nativeElement.querySelector('ds-empty-state button') as HTMLButtonElement).click();
    await fixture.whenStable();
    await vi.waitFor(() => expect(fixture.componentInstance.loading()).toBe(false)); fixture.detectChanges();
    expect(fixture.componentInstance.loadFailed()).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('Aún no hay pedidos');
    expect(fixture.nativeElement.textContent).not.toContain('Ver todos los pedidos');
  });
});

describe('order list UX', () => {
  const order = (status: OrderDto['status']): OrderDto => ({
    id: 'test-order', code: '1001', status, channel: 'WEB', delivery: null, serviceNote: null, trackingCode: null,
    currency: 'PEN', totalCents: 1000, customerName: 'Cliente de prueba', customerPhone: null,
    conversationId: null, createdAt: '2026-10-07T12:00:00Z', updatedAt: '2026-10-07T12:00:00Z',
    items: [], payments: [], conversation: null,
  });

  async function setup(initial: Record<string, string> = {}, data: OrderDto[] = [], scope?: OrderListScope, createDraft = false, detailPage = false) {
    const params = new BehaviorSubject(convertToParamMap(initial));
    const orderParams = new BehaviorSubject(convertToParamMap({}));
    const api = { getPaymentProvider: async () => ({ mockMode: true }), listProducts: async () => [], list: vi.fn(async () => data),
      get: vi.fn(async (id: string): Promise<OrderDto> => ({ ...order('PAID'), id, trackingCode: 'TRACK-123' })), create: vi.fn(async () => order('DRAFT')),
      setInternalNote: vi.fn(async (_id: string, text: string) => ({ text })),
      refundUnavailableInventory: vi.fn(async (id: string): Promise<OrderDto> => ({
        ...order('CANCELLED'), id, paymentState: 'refunded',
      })),
      reconcileInventoryRefund: vi.fn(async (id: string): Promise<OrderDto> => ({
        ...order('PENDING_PAYMENT'), id, paymentState: 'inventory_refund_pending', refundedCents: 250,
      })),
      refundRemainingInventory: vi.fn(async (id: string, _expectedRefundedCents: number): Promise<OrderDto> => ({
        ...order('CANCELLED'), id, paymentState: 'refunded', refundedCents: 1000,
      })),
      updateStatus: vi.fn(async (id: string, status: OrderDto['status']) => ({ ...order(status), id })) };
    TestBed.configureTestingModule({ imports: [OrdersPage], providers: [provideRouter([]),
      { provide: ActivatedRoute, useValue: { queryParamMap: params, paramMap: orderParams, snapshot: { queryParams: initial, queryParamMap: convertToParamMap(initial), data: { orderScope: scope, createDraft, orderDetail: detailPage } } } },
      { provide: OrdersApiService, useValue: api },
    ] });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(OrdersPage);
    fixture.detectChanges(); await fixture.whenStable();
    await vi.waitFor(() => expect(fixture.componentInstance.loading()).toBe(false)); fixture.detectChanges();
    return { fixture, page: fixture.componentInstance, api, params, orderParams, navigate };
  }

  it('opens the shared state filters from search and keeps only the view button beside it', async () => {
    const { fixture, navigate } = await setup({}, [order('PAID')]);
    const root = fixture.nativeElement as HTMLElement;
    const search = root.querySelector<HTMLInputElement>('#orders-list-query')!;
    search.click();
    fixture.detectChanges();
    expect(root.querySelector('#orders-status-filter')).toBeNull();
    expect(search.getAttribute('aria-expanded')).toBe('true');

    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(root.querySelector('ds-catalog-filter-panel')).toBeNull();

    search.click();
    fixture.detectChanges();
    Array.from(root.querySelectorAll<HTMLButtonElement>('#orders-status-panel [role="option"]'))
      .find(option => option.textContent?.trim() === 'Estado del pedido')!.click();
    fixture.detectChanges();
    Array.from(root.querySelectorAll<HTMLButtonElement>('#orders-status-panel [role="option"]'))
      .find(option => option.textContent?.trim() === 'Por preparar')!.click();
    fixture.detectChanges();
    expect(root.querySelector('ds-catalog-filter-panel')).toBeNull();
    expect(navigate).toHaveBeenCalledWith([], expect.objectContaining({ queryParams: { tab: 'all', status: 'PAID', q: null } }));
  });

  it('combines URL filters and displays their removable chips in the search bar', async () => {
    const first = { ...order('PAID'), id: 'first', paymentState: 'manual_review' };
    const second = { ...first, id: 'second', channel: 'WHATSAPP' };
    const third = { ...first, id: 'third', paymentState: null };
    const { fixture, page, navigate } = await setup({ channel: 'WEB', payment: 'manual_review', delivery: 'none' }, [first, second, third]);
    expect(page.filteredOrders().map(row => row.id)).toEqual(['first']);
    const chips = fixture.nativeElement.querySelector('[dsCatalogIndexSearch] ds-catalog-filter-chips') as HTMLElement;
    expect(chips.textContent).toContain('Tienda web');
    expect(chips.textContent).toContain('En revisión');
    chips.querySelector<HTMLButtonElement>('[aria-label="Quitar filtro: Canal · Tienda web"]')!.click();
    expect(navigate).toHaveBeenCalledWith([], expect.objectContaining({ queryParams: { channel: null, q: null }, queryParamsHandling: 'merge' }));
  });

  it('sorts visible orders without losing selection and clears selection on a new query', async () => {
    const { fixture, page } = await setup({}, [
      { ...order('PAID'), id: 'first', totalCents: 3000 },
      { ...order('PAID'), id: 'second', totalCents: 1000 },
    ]);
    page.chooseOrder('first', true);
    fixture.detectChanges();
    const table = fixture.nativeElement.querySelector('.orders-index-table') as HTMLTableElement;
    expect(table.tHead?.querySelector('[colspan]')?.textContent).toContain('Exportar selección');
    expect(table.tHead?.querySelector('input[type=checkbox]')).toBeTruthy();
    page.sortOrders('total');
    expect(page.displayOrders().map(row => row.id)).toEqual(['second', 'first']);
    expect(page.chosenOrders().map(row => row.id)).toEqual(['first']);
    page.showOnlySelected.set(true);
    expect(page.visibleOrders().map(row => row.id)).toEqual(['first']);
    page.chooseOrder('first', false);
    fixture.detectChanges();
    expect(table.tHead?.querySelector('[colspan]')).toBeNull();
    expect(table.tHead?.textContent).toContain('Fecha');
    expect(page.showOnlySelected()).toBe(false);
    expect(page.visibleOrders()).toHaveLength(2);
    page.chooseVisibleOrders(true);
    expect(page.allOrdersChosen()).toBe(true);
    await page.load(true);
    expect(page.chosenOrders()).toHaveLength(0);
  });

  it.each([undefined, 'drafts' as const])('opens the same draft editor from the %s list', async scope => {
    const { fixture, navigate } = await setup({}, [], scope);
    const empty = fixture.nativeElement.querySelector('ds-empty-state') as HTMLElement;
    Array.from(empty.querySelectorAll('button')).find(button => button.textContent?.includes('Crear pedido'))!.click();
    expect(navigate).toHaveBeenCalledWith(['/orders/drafts/new']);
  });

  it('searches abandoned checkouts without applying general order filters or offering creation', async () => {
    const { fixture, api } = await setup({ q: 'prueba', status: 'PAID', vista: 'kanban' }, [
      { ...order('CANCELLED'), paymentState: 'expired' },
    ], 'abandoned');
    expect(api.list).toHaveBeenCalledWith({ scope: 'abandoned', q: 'prueba' });
    expect((fixture.nativeElement.querySelector('header') as HTMLElement).textContent).not.toContain('Crear pedido');
    expect(fixture.nativeElement.querySelector('table').textContent).toContain('Pago vencido');
  });

  it.each(['drafts', 'abandoned'] as const)('shares filtering, ordering, columns and selection in %s', async scope => {
    const status = scope === 'drafts' ? 'DRAFT' : 'CANCELLED';
    const first = { ...order(status), id: 'first' };
    const second = { ...first, id: 'second', channel: 'WHATSAPP' };
    const { fixture, page, api } = await setup({ channel: 'WEB' }, [first, second], scope);
    const root = fixture.nativeElement as HTMLElement;
    expect(api.list).toHaveBeenCalledWith({ scope, q: undefined });
    expect(page.filteredOrders().map(row => row.id)).toEqual(['first']);
    expect(root.querySelector('ds-catalog-filter-chips')?.textContent).toContain('Canal: Tienda web');
    expect(root.querySelector('#orders-sort-options')).toBeTruthy();
    expect(root.querySelector('app-catalog-column-controls')).toBeTruthy();
    root.querySelector<HTMLInputElement>('.orders-index-table tbody input[type=checkbox]')!.click();
    fixture.detectChanges();
    expect(root.querySelector('.orders-index-table thead [colspan]')?.textContent).toContain('Exportar selección');
  });

  it('applies the archive option before fetching orders and keeps it in the URL', async () => {
    const archived = { ...order('PAID'), id: 'archived', archivedAt: '2026-12-10T12:00:00Z' };
    const { fixture, page, api, navigate } = await setup({ hideArchived: '1' }, [archived, order('PAID')]);
    expect(api.list).toHaveBeenCalledWith(expect.objectContaining({ hideArchived: true }));
    expect(page.filteredOrders().map(entry => entry.id)).toEqual(['test-order']);
    const toggle = fixture.nativeElement.querySelector('#orders-view-options input[role=switch]') as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    toggle.click();
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { hideArchived: null, q: null } }));
  });

  it('shows the recorded item title, price and quantity in the quick preview', async () => {
    const item = { id: 'line-item', productId: null, variantId: null, title: 'Taza', quantity: 2, unitCents: 1500, totalCents: 3000, product: null };
    const { fixture } = await setup({}, [{ ...order('PAID'), items: [item] }]);
    const preview = fixture.nativeElement.querySelector('#order-items-test-order') as HTMLElement;
    expect(preview.textContent).toContain('Taza');
    expect(preview.textContent).toContain('por unidad');
    expect(preview.querySelector('[aria-label="Cantidad: 2"]')?.textContent).toContain('× 2');
    expect(preview.textContent).toContain('Ver pedido');
  });

  it('reuses matching customer details and applies manual edits only when confirmed', async () => {
    const known = { ...order('PAID'), customerName: 'Cliente de prueba', customerPhone: '5550100' };
    const { page, api } = await setup({}, [known, { ...known, id: 'repeated-order' }], 'drafts', true);
    page.searchContacts('Cliente');
    await vi.waitFor(() => expect(page.contactResults()).toHaveLength(1));
    expect(api.list).toHaveBeenCalledWith({ tab: 'all', q: 'Cliente' });
    page.selectContact(page.contactResults()[0]);
    page.openContactForm();
    page.contactForm.controls.name.setValue('Nombre editado');
    expect(page.contactLabel()).toBe('Cliente de prueba');
    page.selectContact(page.contactForm.getRawValue());
    expect(page.contactLabel()).toBe('Nombre editado');
    expect(page.draftPending()).toBe(true);
  });

  it('combines selected catalog products and a custom item in the order currency', async () => {
    const { page, api } = await setup({}, [], 'drafts', true);
    page.products.set([
      { id: 'first', name: 'Cuaderno', basePriceCents: 900, currency: 'PEN', isAvailable: true },
      { id: 'second', name: 'Libro', basePriceCents: 1200, currency: 'PEN', isAvailable: true },
    ]);
    page.openProductPicker();
    page.pickProduct('first', true);
    page.pickProduct('second', true);
    page.addPickedProducts();
    await page.openCustomItem();
    page.customForm.patchValue({ title: 'Artículo adicional', price: '2,50', quantity: 2, weight: '0,25' });
    page.addCustomItem();
    expect(page.createSummary()).toEqual({ totalCents: 2600, currency: 'PEN' });
    await page.createOrder();
    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({
      currency: 'PEN',
      items: [
        { productId: 'first', title: 'Cuaderno', unitCents: 900, quantity: 1 },
        { productId: 'second', title: 'Libro', unitCents: 1200, quantity: 1 },
        { title: 'Artículo adicional', unitCents: 250, quantity: 2, customItem: { taxable: true, physical: true, weightGrams: 250 } },
      ],
    }));
  });

  it('keeps selected products when searching or filtering the picker', async () => {
    const { page } = await setup({}, [], 'drafts', true);
    page.products.set([
      { id: 'first', name: 'Cuaderno', sku: 'CUA', categories: ['Papelería'], vendor: 'Local', basePriceCents: 900, currency: 'PEN', isAvailable: true },
      { id: 'second', name: 'Libro', sku: 'LIB', categories: ['Lectura'], vendor: 'Editorial', basePriceCents: 1200, currency: 'PEN', isAvailable: true,
        variants: [{ id: 'edition', sku: 'LIB-2', option1Value: 'Tapa dura', priceCents: 1200, stockQty: 3, isAvailable: true }] },
    ]);
    page.openProductPicker();
    page.pickProduct('first', true);
    page.productSearchBy.set('sku');
    page.productQuery.set('LIB');
    expect(page.pickerProducts().map(product => product.id)).toEqual(['second']);
    page.togglePickerFilterValue('categories', 'Papelería');
    expect(page.pickerProducts()).toEqual([]);
    page.togglePickerFilterValue('categories', 'Lectura');
    page.togglePickerFilterValue('vendor', 'Local');
    expect(page.pickerProducts()).toEqual([]);
    page.clearPickerFilters('vendor');
    page.productSearchBy.set('variantTitle');
    page.productQuery.set('tapa dura');
    expect(page.pickerProducts().map(product => product.id)).toEqual(['second']);
    page.onlyPicked.set(true);
    expect(page.pickerProducts().map(product => product.id)).toEqual(['first']);
  });

  it('omits the weight of a nonphysical custom line and keeps its tax choice', async () => {
    const { page } = await setup({}, [], 'drafts', true);
    await page.openCustomItem();
    page.customForm.patchValue({ title: 'Artículo sin envío', price: '10', taxable: false, weight: '1,5' });
    expect(page.customWeightGrams()).toBe(1500);
    page.customForm.controls.physical.setValue(false);
    page.addCustomItem();
    expect(page.createForm.controls.items.at(0).controls.customItem.value).toEqual({ taxable: false, physical: false });
  });

  it('shows added products as locked when reopening and preserves the edited unit price', async () => {
    const { page, fixture, api } = await setup({}, [], 'drafts', true);
    page.products.set([{ id: 'first', name: 'Cuaderno', basePriceCents: 900, currency: 'PEN', isAvailable: true }]);
    page.openProductPicker();
    page.pickProduct('first', true);
    page.addPickedProducts();
    page.openProductPicker();
    fixture.detectChanges();
    const checkbox = fixture.nativeElement.querySelector('dialog input[type="checkbox"]') as HTMLInputElement;
    expect(checkbox.checked).toBe(true);
    expect(checkbox.disabled).toBe(true);
    expect(page.pickerSelectionCount()).toBe(1);
    expect(page.canAddPicked()).toBe(false);
    page.pickProduct('first', true);
    page.addPickedProducts();
    expect(page.createForm.controls.items.length).toBe(1);

    page.openLinePrice(900);
    page.linePrice.setValue('7,25');
    page.applyLinePrice(0);
    expect(page.createSummary()?.totalCents).toBe(725);
    await page.createOrder();
    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({
      items: [{ productId: 'first', title: 'Cuaderno', unitCents: 725, quantity: 1 }],
    }));
  });

  it('offers the order history when there are completed orders but no pending ones', async () => {
    const { page, fixture, api, navigate } = await setup();
    api.list.mockResolvedValueOnce([]).mockResolvedValueOnce([order('COMPLETED')]);
    await page.load();
    fixture.detectChanges();

    const empty = fixture.nativeElement.querySelector('ds-empty-state') as HTMLElement;
    expect(empty.textContent).toContain('No hay pedidos pendientes');
    expect(empty.querySelector('.ds-empty__visual')?.nextElementSibling?.textContent).toContain('No hay pedidos pendientes');
    const history = Array.from(empty.querySelectorAll('button')).find(button => button.textContent?.includes('Ver todos los pedidos'));
    expect(history).toBeDefined();
    history?.click();
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: expect.objectContaining({ tab: 'all' }) }));
  });

  it('removes either URL filter while preserving the other', async () => {
    const { fixture, navigate } = await setup({ tab: 'all', status: 'PAID', q: 'prueba' });
    (fixture.nativeElement.querySelector('[dsCatalogIndexSearch] [aria-label="Borrar búsqueda"]') as HTMLButtonElement).click();
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { q: null }, queryParamsHandling: 'merge' }));
    (fixture.nativeElement.querySelector('[dsCatalogIndexSearch] ds-catalog-filter-chips [aria-label="Quitar filtro de estado"]') as HTMLButtonElement).click();
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { status: null, q: 'prueba' }, queryParamsHandling: 'merge' }));
  });

  it('shows payment status in the mobile list and desktop table without inferring it from order status', async () => {
    const paid = { ...order('PAID'), payments: [{ id: 'payment', status: 'SUCCEEDED' as const, provider: 'test', amountCents: 1000, currency: 'PEN', checkoutUrl: null, externalId: null, createdAt: '2026-10-07T12:00:00Z' }] };
    const { fixture } = await setup({ tab: 'all' }, [paid, { ...order('CANCELLED'), id: 'no-payment' },
      { ...order('PENDING_PAYMENT'), id: 'under-review', paymentState: 'manual_review' }]);
    const mobile = fixture.nativeElement.querySelector('[aria-label="Lista de pedidos"]');
    expect(mobile.textContent).toContain('Por preparar');
    expect(mobile.textContent).toContain('Pago: Pagado');
    expect(mobile.textContent).toContain('Pendiente de confirmación');
    expect(mobile.textContent).toContain('Pago: En revisión');
    expect(mobile.textContent).toContain('Pago: Sin registro');
    const table = fixture.nativeElement.querySelector('table');
    expect(table.querySelector('[data-status="PAID"]').textContent).toContain('Por preparar');
    expect(table.querySelector('[data-status="PENDING_PAYMENT"]').textContent).toContain('Pendiente de confirmación');
    expect(table.textContent).toContain('Pagado');
    expect(table.textContent).toContain('En revisión');
  });

  it('offers manual settlement and suppresses duplicate payment links during review', async () => {
    const { page } = await setup();
    const pending = { ...order('PENDING_PAYMENT'), paymentState: 'manual_review' };
    expect(page.canCollect(pending)).toBe(false);
    expect(page.nextActions(pending)).toContainEqual({ status: 'PAID', label: 'Confirmar abono' });
  });

  it('shows the inventory conflict and offers settlement without another collection', async () => {
    const { page, fixture, api } = await setup({}, [], undefined, false, true);
    const pending = { ...order('PENDING_PAYMENT'), paymentState: 'inventory_review' };
    page.selected.set(pending);
    fixture.detectChanges();
    const view = fixture.nativeElement as HTMLElement;
    expect(view.textContent).toContain('Inventario en revisión');
    expect(view.textContent).not.toContain('Generar enlace de pago');
    const action = Array.from(view.querySelectorAll('ds-button button'))
      .find((button) => button.textContent?.trim() === 'Confirmar pedido') as HTMLButtonElement;
    action.click();
    fixture.detectChanges();
    const dialog = view.querySelector('dialog')!;
    expect(dialog.textContent).toContain('Si hay unidades disponibles');
    dialog.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    await fixture.whenStable();
    expect(api.updateStatus).toHaveBeenCalledWith(pending.id, 'PAID', undefined);
  });

  it('confirms a full refund and keeps an unconfirmed result retryable', async () => {
    const { page, fixture, api } = await setup({}, [], undefined, false, true);
    const pending: OrderDto = {
      ...order('PENDING_PAYMENT'), channel: 'WHATSAPP', paymentState: 'inventory_review',
      payments: [{
        id: 'captured', status: 'SUCCEEDED', provider: 'mercadopago', amountCents: 1000,
        currency: 'PEN', checkoutUrl: null, externalId: '123', createdAt: '2026-10-07T12:00:00Z',
      }],
    };
    api.refundUnavailableInventory.mockResolvedValueOnce({ ...pending, paymentState: 'inventory_refund_pending' });
    api.refundUnavailableInventory.mockResolvedValueOnce({ ...pending, status: 'CANCELLED', paymentState: 'refunded' });
    page.selected.set(pending);
    fixture.detectChanges();
    const view = fixture.nativeElement as HTMLElement;
    const click = (label: string) => {
      const button = Array.from(view.querySelectorAll<HTMLButtonElement>('ds-button button'))
        .find((candidate) => candidate.textContent?.trim() === label)!;
      button.click();
      fixture.detectChanges();
    };
    click('Reembolsar pedido');
    expect(api.refundUnavailableInventory).not.toHaveBeenCalled();
    click('Confirmar reembolso');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(view.textContent).toContain('Reembolso pendiente');
    expect(view.textContent).not.toContain('Generar enlace de pago');
    click('Reintentar reembolso');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.refundUnavailableInventory.mock.calls).toEqual([[pending.id], [pending.id]]);
    expect(view.textContent).toContain('Reembolsado');
    expect(view.textContent).not.toContain('Pagado');
  });

  it('checks a partial refund without resubmitting the charge', async () => {
    const { page, fixture, api } = await setup({}, [], undefined, false, true);
    const pending: OrderDto = {
      ...order('PENDING_PAYMENT'), channel: 'WHATSAPP', paymentState: 'inventory_refund_pending',
      payments: [{
        id: 'captured', status: 'SUCCEEDED', provider: 'mercadopago', amountCents: 1000,
        currency: 'PEN', checkoutUrl: null, externalId: '123', createdAt: '2026-10-07T12:00:00Z',
      }],
    };
    api.reconcileInventoryRefund.mockResolvedValueOnce({ ...pending, refundedCents: 250 });
    page.selected.set(pending);
    fixture.detectChanges();
    const view = fixture.nativeElement as HTMLElement;
    const button = Array.from(view.querySelectorAll<HTMLButtonElement>('ds-button button'))
      .find((candidate) => candidate.textContent?.trim() === 'Consultar reembolso')!;
    button.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.reconcileInventoryRefund).toHaveBeenCalledWith(pending.id);
    expect(api.refundUnavailableInventory).not.toHaveBeenCalled();
    expect(view.textContent).toContain('Reembolso parcial confirmado');
    expect(view.textContent).toContain(page.formatMoney(750, 'PEN'));
    expect(view.textContent).not.toContain('Reintentar reembolso');
    const balance = Array.from(view.querySelectorAll<HTMLButtonElement>('ds-button button'))
      .find((candidate) => candidate.textContent?.trim() === 'Reembolsar saldo')!;
    balance.click();
    fixture.detectChanges();
    const dialog = view.querySelector('dialog')!;
    expect(dialog.textContent).toContain(page.formatMoney(750, 'PEN'));
    expect(api.refundRemainingInventory).not.toHaveBeenCalled();
    dialog.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.refundRemainingInventory).toHaveBeenCalledWith(pending.id, 250);
    expect(view.textContent).toContain('Reembolsado');
  });

  it('shows test mode only next to a collectable order', async () => {
    const { page, fixture } = await setup({}, [], undefined, false, true);
    const view = fixture.nativeElement as HTMLElement;
    expect(view.textContent).not.toContain('Cobro de prueba');
    page.selected.set(order('PENDING_PAYMENT'));
    fixture.detectChanges();
    expect(view.querySelector('ds-page-frame')?.textContent).toContain('Cobro de prueba');
    page.mockMode.set(false);
    fixture.detectChanges();
    expect(view.textContent).not.toContain('Cobro de prueba');
  });

  it('shows a single temporary confirmation through the console toast service and keeps copy failures visible', async () => {
    const { page, fixture } = await setup({}, [], undefined, false, true);
    await page.loadDetail('test-order');
    fixture.detectChanges();
    const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('Unavailable')) },
    });
    vi.useFakeTimers();
    try {
      await page.copyLink('https://example.test/payment');
      fixture.detectChanges();
      const toasts = TestBed.inject(DsToastService);
      expect(toasts.toasts()).toEqual([expect.objectContaining({ tone: 'success', message: 'Enlace copiado' })]);
      vi.advanceTimersByTime(5000);
      fixture.detectChanges();
      expect(toasts.toasts()).toHaveLength(0);

      await page.copyLink('https://example.test/payment');
      vi.advanceTimersByTime(5000);
      fixture.detectChanges();
      await Promise.resolve();
      fixture.detectChanges();
      expect(toasts.errorAnnouncement()).toContain('Abre la página de pago');
    } finally {
      if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard);
      else Reflect.deleteProperty(navigator, 'clipboard');
      vi.useRealTimers();
    }
  });

  it('retains search and status on legacy board links', async () => {
    const { page, fixture, api } = await setup({ tab: 'all', vista: 'kanban', status: 'CANCELLED', q: 'prueba' }, [order('CANCELLED')]);
    expect(api.list).toHaveBeenCalledWith({ scope: 'orders', tab: 'all', status: 'CANCELLED', q: 'prueba' });
    expect(fixture.nativeElement.querySelector('table')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('#orders-view-kind')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Cliente de prueba');
    expect(page.filteredOrders()).toHaveLength(1);
  });

  it('shows a search-empty recovery instead of prompting creation and clears the URL filters', async () => {
    const { page, fixture, params, api, navigate } = await setup({ tab: 'all', q: 'sin coincidencia', status: 'PAID' });
    expect(fixture.nativeElement.textContent).toContain('No hay coincidencias');
    expect(fixture.nativeElement.querySelector('ds-empty-state').textContent).not.toContain('Crear pedido');
    page.clearFilters();
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { q: null, status: null, channel: null, payment: null, delivery: null, hideArchived: null }, queryParamsHandling: 'merge' }));
    params.next(convertToParamMap({ tab: 'all' }));
    await fixture.whenStable(); fixture.detectChanges();
    expect(api.list).toHaveBeenLastCalledWith({ scope: 'orders', tab: 'all', q: undefined, status: undefined });
    expect(fixture.nativeElement.textContent).toContain('Aún no hay pedidos');
  });

  it('debounces search and applies a status without losing the current query', async () => {
    const { page, navigate } = await setup();
    page.onSearch('pri'); page.onSearch('primero');
    expect(navigate).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith([], expect.objectContaining({ queryParams: { q: 'primero' }, replaceUrl: true })));
    page.onSearch('segundo'); page.onStatusFilter('PAID');
    expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { tab: 'all', status: 'PAID', q: 'segundo' } }));
  });

  it('uses a readable list by default and ignores unsupported URL values', () => {
    expect(readOrderList(convertToParamMap({ vista: 'unsupported', status: 'unknown' }))).toEqual({ tab: 'new', query: '', status: 'ALL' });
  });

  it('shows loading immediately, ignores older responses, and discards a pending request when leaving the detail', async () => {
    const { page, fixture, api } = await setup({}, [], undefined, false, true);
    let resolveFirst!: (value: OrderDto) => void;
    api.get.mockImplementationOnce(() => new Promise(resolve => { resolveFirst = resolve; }));
    const first = page.loadDetail('first'); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[aria-label="Cargando detalle del pedido"]')).not.toBeNull();
    await page.loadDetail('second');
    resolveFirst({ ...order('PAID'), id: 'first' }); await first;
    expect(page.selected()?.id).toBe('second');
    let resolveClosed!: (value: OrderDto) => void;
    api.get.mockImplementationOnce(() => new Promise(resolve => { resolveClosed = resolve; }));
    const closed = page.loadDetail('closed');
    fixture.destroy();
    resolveClosed({ ...order('PAID'), id: 'closed' }); await closed;
    expect(page.selected()).toBeNull();
  });

  it('loads the order from its route and links back to the filtered source list', async () => {
    const { fixture, page, api, navigate, orderParams } = await setup({ desde: 'drafts', q: 'perfume' }, [], undefined, false, true);
    orderParams.next(convertToParamMap({ orderId: 'test-order' }));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(api.get).toHaveBeenCalledExactlyOnceWith('test-order');
    expect(api.list).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('h1').textContent).toContain('#1001');
    expect(fixture.nativeElement.querySelector('dialog')).toBeNull();
    const header = fixture.nativeElement.querySelector('ds-page-header') as HTMLElement;
    const fulfillment = fixture.nativeElement.querySelector('[aria-labelledby="order-detail-products"]') as HTMLElement;
    expect(fulfillment.querySelector('button[aria-label="Preparar"]')).toBeTruthy();
    const menuTrigger = header.querySelector('button[aria-label="Más acciones"]') as HTMLButtonElement;
    expect(menuTrigger.textContent?.trim()).toBe('');
    expect(menuTrigger.querySelector('ds-icon[name="moreHorizontal"]')).toBeTruthy();
    const options = Array.from(header.querySelectorAll('[role="menuitem"]'));
    expect(options.map(option => option.textContent?.trim())).toEqual([
      'Copiar número de pedido', 'Ver correo al comprador', 'Archivar pedido',
    ]);
    expect(options.every(option => option.querySelector('ds-icon'))).toBe(true);
    page.closeDetail();
    expect(navigate).toHaveBeenCalledWith(['/orders/drafts'], { queryParams: { q: 'perfume' } });
  });

  it('confirms preparation in the items section and can dismiss without updating the order', async () => {
    const { page, fixture, api } = await setup({}, [], undefined, false, true);
    await page.loadDetail('test-order');
    fixture.detectChanges();
    const prepare = fixture.nativeElement.querySelector('button[aria-label="Preparar"]') as HTMLButtonElement;
    prepare.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('dialog h2').textContent).toBe('Preparar');
    expect(api.updateStatus).not.toHaveBeenCalled();

    (fixture.nativeElement.querySelector('dialog button[type="button"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('dialog')).toBeNull();
    expect(api.updateStatus).not.toHaveBeenCalled();

    prepare.click();
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('dialog button[type="submit"]') as HTMLButtonElement).click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(api.updateStatus).toHaveBeenCalledExactlyOnceWith('test-order', 'FULFILLING', undefined);
    expect(fixture.nativeElement.querySelector('dialog')).toBeNull();
  });

  it('edits the internal note and preserves it through a status update', async () => {
    const { page, fixture, api } = await setup({}, [], undefined, false, true);
    api.get.mockResolvedValueOnce({ ...order('PAID'), internalNote: { text: 'Preparar caja' } });
    await page.loadDetail('test-order');
    fixture.detectChanges();
    const note = fixture.nativeElement.querySelector('[aria-labelledby="order-note-heading"]') as HTMLElement;
    expect(note.textContent).toContain('Preparar caja');
    note.querySelector('button')?.click();
    fixture.detectChanges();
    const editor = fixture.nativeElement.querySelector('dialog textarea') as HTMLTextAreaElement;
    expect(editor.value).toBe('Preparar caja');
    editor.value = 'Caja lista';
    editor.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('dialog button[type="submit"]') as HTMLButtonElement).click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(api.setInternalNote).toHaveBeenCalledExactlyOnceWith('test-order', 'Caja lista');
    await page.advance(order('PAID'), 'FULFILLING');
    fixture.detectChanges();
    expect(note.textContent).toContain('Caja lista');
  });

  it('redirects legacy order query links to the standalone detail', async () => {
    const { navigate } = await setup({ orderId: 'test-order', q: 'perfume' }, [], 'drafts');
    expect(navigate).toHaveBeenCalledWith(['/orders', 'test-order'], { queryParams: { q: 'perfume', desde: 'drafts' }, replaceUrl: true });
  });

  it('retries a failed order detail and hydrates the existing tracking code', async () => {
    const { page, fixture, api } = await setup({}, [], undefined, false, true);
    api.get.mockRejectedValueOnce(new Error('offline'));
    await page.loadDetail('retry'); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('ds-page-frame').textContent).toContain('No pudimos abrir el pedido');
    (fixture.nativeElement.querySelector('ds-page-frame ds-empty-state button') as HTMLButtonElement).click();
    await fixture.whenStable(); fixture.detectChanges();
    expect(api.get).toHaveBeenLastCalledWith('retry');
    expect(page.selected()?.id).toBe('retry');
    expect(page.detailFailed()).toBe(false);
    expect(page.trackingDraft()).toBe('TRACK-123');
  });

  it('updates the product subtotal and prevents submitting fractional or missing quantities', async () => {
    const { page, fixture, api } = await setup({}, [], 'drafts', true);
    page.products.set([{ id: 'product', name: 'Producto de prueba', basePriceCents: 1250, currency: 'PEN', isAvailable: true }]);
    page.openProductPicker(); page.pickProduct('product', true); page.addPickedProducts(); fixture.detectChanges();
    expect(page.errorMessage()).toBeNull();
    page.createForm.controls.items.at(0).controls.quantity.setValue(3);
    expect(page.createSummary()).toMatchObject({ totalCents: 3750 });
    for (const quantity of [0, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1]) {
      page.createForm.controls.items.at(0).controls.quantity.setValue(quantity); fixture.detectChanges();
      (fixture.nativeElement.querySelector('ds-button[type="submit"] button') as HTMLButtonElement).click();
      await fixture.whenStable(); fixture.detectChanges();
      expect(page.createSummary()).toBeNull();
      expect(fixture.nativeElement.querySelector('#order-quantity-error-0').textContent).toContain('cantidad entera');
      expect(api.create).not.toHaveBeenCalled();
    }
    page.createForm.controls.items.at(0).controls.quantity.setValue(2); fixture.detectChanges();
    expect(page.createForm.valid).toBe(true);
    expect(page.errorMessage()).toBeNull();
    expect(fixture.nativeElement.querySelector('#order-quantity-error-0')).toBeNull();
    expect(page.createSummary()?.totalCents).toBe(2500);
  });

  it('submits a valid order from the editor button instead of cancelling the submit event', async () => {
    const { page, fixture, api, navigate } = await setup({}, [], 'drafts', true);
    page.products.set([{ id: 'product', name: 'Producto de prueba', basePriceCents: 1250, currency: 'PEN', isAvailable: true }]);
    page.openProductPicker(); page.pickProduct('product', true); page.addPickedProducts();
    page.createForm.controls.items.at(0).controls.quantity.setValue(2);
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('ds-button[type="submit"] button') as HTMLButtonElement).click();
    await fixture.whenStable(); fixture.detectChanges();
    expect(api.create).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ createPaymentLink: false, items: [{ productId: 'product', title: 'Producto de prueba', quantity: 2, unitCents: 1250 }] }));
    expect(navigate).toHaveBeenCalledWith(['/orders', 'test-order'], { queryParams: { desde: 'drafts' }, replaceUrl: true });
  });

  it('does not offer a new charge for cancelled or already-paid orders', async () => {
    const { page, fixture } = await setup({}, [], undefined, false, true);
    for (const status of ['CANCELLED', 'PAID', 'COMPLETED'] as const) {
      page.selected.set(order(status)); fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('ds-page-frame').textContent).not.toContain('Generar enlace de pago');
      expect(page.canCollect(order(status))).toBe(false);
      await page.createLink(order(status));
      expect(page.saving()).toBe(false);
    }
    page.selected.set(order('PENDING_PAYMENT')); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('ds-page-frame').textContent).toContain('Generar enlace de pago');
  });
});
