import { DsCatalogIndexThumbnailComponent, DsQuantityComponent, DsNotifyDirective, DsToastComponent, DsToastService } from '@agopify/ui';
import { DsCheckboxComponent, DsMenuComponent, DsModalDirective, DsPageFrameComponent, DsSaveBarComponent, DsSelectComponent } from '@agopify/ui';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  signal,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { map, startWith } from 'rxjs';
import { DsButtonComponent } from '@agopify/ui';
import { DsEmptyStateComponent } from '@agopify/ui';
import { DsIconComponent } from '@agopify/ui';
import { DsPageHeaderComponent } from '@agopify/ui';
import {
  OrderDto,
  CustomOrderItem,
  OrderListScope,
  OrderStatus,
  OrdersApiService,
  ProductOption,
} from '../../core/api/orders-api.service';
import { AuthApiService } from '../../core/auth/auth-api.service';
import { TenantsApiService } from '../../core/api/tenants-api.service';
import { readOrderList } from './order-list';

type ViewMode = 'table' | 'kanban';
type TabMode = 'new' | 'all';
type PickerFilter = 'categories' | 'tags' | 'vendor';
type OrderContact = { name: string; phone: string };
const ORDER_PRICE_PATTERN = /^\d{1,7}(?:[.,]\d{1,2})?$/;
const GRAMS_PER_WEIGHT_UNIT = { kg: 1000, g: 1, lb: 453.59237, oz: 28.349523125 } as const;

function orderPriceCents(price: string): number {
  const [whole, decimal = ''] = price.replace(',', '.').split('.');
  return Number(whole) * 100 + Number(decimal.padEnd(2, '0'));
}

const KANBAN_COLUMNS = [
  { id: 'PENDING_PAYMENT', label: 'Por pagar', icon: 'creditCard' },
  { id: 'PAID', label: 'Pagado', icon: 'check' },
  { id: 'FULFILLING', label: 'Preparando', icon: 'package' },
  { id: 'SHIPPED', label: 'Enviado', icon: 'truck' },
  { id: 'COMPLETED', label: 'Completado', icon: 'check' },
] as const;

@Component({
  selector: 'app-orders-page',
  standalone: true,
  imports: [
    DsQuantityComponent, DsNotifyDirective,
    DsToastComponent,
    DsCheckboxComponent,
    DsCatalogIndexThumbnailComponent,
    DsPageFrameComponent,
    DsSaveBarComponent,
    DsMenuComponent,
    DsModalDirective,
    DsSelectComponent,
    DatePipe,
    ReactiveFormsModule,
    RouterLink,
    DsButtonComponent,
    DsEmptyStateComponent,
    DsIconComponent,
    DsPageHeaderComponent,
  ],
  templateUrl: './orders.page.html',
  styleUrl: './orders.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrdersPage {
  private readonly notifications = inject(DsToastService);
  private readonly api = inject(OrdersApiService);
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly tenants = inject(TenantsApiService);
  private searchTimer: ReturnType<typeof setTimeout> | undefined;
  private contactTimer: ReturnType<typeof setTimeout> | undefined;
  private contactRequest = 0;
  private listRequest = 0;
  private detailRequest = 0;

  readonly scope = this.route.snapshot.data?.['orderScope'] as Exclude<OrderListScope, 'orders'> | undefined;
  readonly createOpen = this.route.snapshot.data?.['createDraft'] === true;
  readonly title = this.scope === 'drafts' ? 'Borradores' : this.scope === 'abandoned' ? 'Pedidos abandonados' : 'Pedidos';
  readonly orders = signal<OrderDto[]>([]);
  readonly products = signal<ProductOption[]>([]);
  readonly productsLoading = signal(false);
  readonly productsFailed = signal(false);
  readonly selected = signal<OrderDto | null>(null);
  readonly detailLoading = signal(false);
  readonly detailFailed = signal(false);
  readonly detailId = signal('');
  readonly loading = signal(!this.createOpen);
  readonly refreshing = signal(false);
  readonly loadFailed = signal(false);
  readonly hasOrderHistory = signal<boolean | null>(null);
  readonly saving = signal(false);
  readonly view = signal<ViewMode>('table');
  readonly tab = signal<TabMode>('new');
  readonly query = signal('');
  readonly statusFilter = signal<OrderStatus | 'ALL'>('ALL');
  readonly mockMode = signal(this.scope !== 'abandoned');
  readonly errorMessage = signal<string | null>(null);
  readonly trackingDraft = signal('');
  readonly reconcileDraft = signal('');
  readonly emailPreview = signal<{ subject: string; status: string; safeHtml: SafeHtml } | null>(null);
  private readonly sanitizer = inject(DomSanitizer);

  readonly columns = KANBAN_COLUMNS;
  readonly hasFilters = computed(() => Boolean(this.query().trim() || this.statusFilter() !== 'ALL'));
  readonly statusFilterLabel = computed(() => {
    const status = this.statusFilter();
    return status === 'ALL' ? '' : this.statusLabel(status);
  });
  readonly summary = computed(() => ({
    total: this.filteredOrders().length,
    awaitingPayment: this.filteredOrders().filter(order => order.status === 'PENDING_PAYMENT').length,
    awaitingFulfillment: this.filteredOrders().filter(order => order.status === 'PAID').length,
  }));

  readonly createForm = this.fb.nonNullable.group({
    items: this.fb.array<ReturnType<OrdersPage['createLine']>>([], Validators.required),
    customerName: [''],
    customerPhone: [''],
  });
  readonly pickerOpen = signal(false);
  readonly productQuery = signal('');
  readonly productSearchBy = signal('all');
  readonly pickerFilter = signal<PickerFilter | ''>('');
  readonly pickerFilterValue = signal('');
  readonly onlyPicked = signal(false);
  readonly pickerFilters = [
    { id: 'categories', label: 'Categorías', icon: 'layers' },
    { id: 'tags', label: 'Etiquetas', icon: 'fileText' },
    { id: 'vendor', label: 'Proveedores', icon: 'package' },
  ] as const;
  readonly pickerLimit = 500;
  readonly pickedProducts = signal<ReadonlySet<string>>(new Set());
  readonly pickerAnnouncement = signal('');
  readonly linePrice = this.fb.nonNullable.control('', [Validators.required, Validators.pattern(ORDER_PRICE_PATTERN)]);
  readonly customOpen = signal(false);
  readonly tenantCurrency = signal('');
  readonly tenantCountry = signal('');
  readonly contactQuery = signal('');
  readonly contactResults = signal<OrderContact[]>([]);
  readonly contactsLoading = signal(false);
  readonly contactsFailed = signal(false);
  readonly contactOpen = signal(false);
  readonly contactForm = this.fb.nonNullable.group({ name: [''], phone: [''] });
  readonly marketLabel = computed(() => {
    const country = this.tenantCountry().toUpperCase();
    return /^[A-Z]{2}$/.test(country) ? new Intl.DisplayNames('es', { type: 'region' }).of(country) : country;
  });
  private currencyRequest?: Promise<string>;
  readonly customForm = this.fb.nonNullable.group({
    title: ['', [Validators.required, Validators.maxLength(200), control => control.value.trim() ? null : { blank: true }]],
    price: ['', [Validators.required, Validators.pattern(ORDER_PRICE_PATTERN)]],
    quantity: [1, [Validators.required, control =>
      Number.isSafeInteger(control.value) && control.value > 0 ? null : { quantity: true }]],
    taxable: [true],
    physical: [true],
    weight: ['0'],
    weightUnit: this.fb.nonNullable.control<keyof typeof GRAMS_PER_WEIGHT_UNIT>('kg'),
  });
  readonly customWeightUnits = Object.keys(GRAMS_PER_WEIGHT_UNIT);
  readonly discardCreateOpen = signal(false);

  private readonly createValues = toSignal(this.createForm.valueChanges.pipe(
    startWith(this.createForm.getRawValue()), map(() => this.createForm.getRawValue()),
  ), { initialValue: this.createForm.getRawValue() });
  readonly contactLabel = computed(() => this.createValues().customerName || this.createValues().customerPhone);
  readonly orderCurrency = computed(() => this.createValues().items[0]?.currency || this.tenantCurrency());
  readonly currencyLabel = computed(() => {
    const currency = this.orderCurrency();
    if (!/^[A-Z]{3}$/.test(currency)) return currency;
    const name = new Intl.DisplayNames('es', { type: 'currency' }).of(currency);
    return name && name !== currency ? `${name} (${currency})` : currency;
  });
  readonly draftPending = computed(() => {
    const { items, customerName, customerPhone } = this.createValues();
    return !!(items.length || customerName || customerPhone);
  });

  searchContacts(query: string): void {
    this.contactQuery.set(query);
    this.contactsFailed.set(false);
    this.contactsLoading.set(true);
    this.contactResults.set([]);
    clearTimeout(this.contactTimer);
    const request = ++this.contactRequest;
    this.contactTimer = setTimeout(() => void this.loadContacts(query.trim(), request), query ? 250 : 0);
  }

  private async loadContacts(query: string, request: number): Promise<void> {
    try {
      const orders = await this.api.list({ tab: 'all', q: query || undefined });
      if (this.destroyRef.destroyed || request !== this.contactRequest) return;
      const contacts = new Map<string, OrderContact>();
      for (const order of orders) {
        const name = order.customerName?.trim() ?? '';
        const phone = order.customerPhone?.trim() ?? '';
        if (!name && !phone) continue;
        const key = phone ? phone.replace(/[^\d]/g, '') || phone : name.toLocaleLowerCase('es');
        if (!contacts.has(key)) contacts.set(key, { name, phone });
      }
      this.contactResults.set([...contacts.values()].slice(0, 12));
    } catch {
      if (!this.destroyRef.destroyed && request === this.contactRequest) this.contactsFailed.set(true);
    } finally {
      if (!this.destroyRef.destroyed && request === this.contactRequest) this.contactsLoading.set(false);
    }
  }

  selectContact(contact: OrderContact): void {
    this.createForm.patchValue({ customerName: contact.name.trim(), customerPhone: contact.phone.trim() });
    this.contactOpen.set(false);
  }

  openContactForm(): void {
    const { customerName, customerPhone } = this.createForm.getRawValue();
    this.contactForm.reset({ name: customerName, phone: customerPhone });
    this.contactOpen.set(true);
  }
  readonly createSummary = computed(() => {
    const items = this.createValues().items;
    if (!items.length || items.some(item => !Number.isSafeInteger(item.quantity) || item.quantity <= 0)) return null;
    const totalCents = items.reduce((sum, item) => sum + item.quantity * item.unitCents, 0);
    return totalCents <= 2_147_483_647 ? { totalCents, currency: items[0].currency } : null;
  });
  readonly addedProductIds = computed(() => new Set(this.createValues().items.flatMap(item => item.productId ? [item.productId] : [])));
  readonly pickerSelectionCount = computed(() => this.addedProductIds().size + this.pickedProducts().size);
  readonly productImages = computed(() => new Map(this.products().map(product => [product.id, product.media?.[0]?.url])));

  readonly pickerProducts = computed(() => {
    const query = this.productQuery().trim().toLocaleLowerCase('es');
    const filter = this.pickerFilter();
    const value = this.pickerFilterValue();
    const selected = this.pickedProducts();
    const added = this.addedProductIds();
    return this.products().filter(product => {
      if (this.onlyPicked()) return added.has(product.id) || selected.has(product.id);
      if (filter && value && !this.productFilterValues(product, filter).includes(value)) return false;
      if (!query) return true;
      const searchBy = this.productSearchBy();
      const fields = searchBy === 'name' ? [product.name] : searchBy === 'sku' ? [product.sku] :
        searchBy === 'id' ? [product.id] : [product.name, product.sku, product.id];
      return fields.some(field => field?.toLocaleLowerCase('es').includes(query));
    });
  });
  readonly pickerFilterValues = computed(() => {
    const filter = this.pickerFilter();
    return filter ? [...new Set(this.products().flatMap(product => this.productFilterValues(product, filter)))]
      .sort((a, b) => a.localeCompare(b, 'es')) : [];
  });

  private productFilterValues(product: ProductOption, filter: PickerFilter): string[] {
    return filter === 'vendor' ? product.vendor ? [product.vendor] : [] : product[filter] ?? [];
  }

  setPickerFilter(filter: PickerFilter | ''): void {
    this.pickerFilter.set(filter);
    this.pickerFilterValue.set('');
  }
  readonly canAddPicked = computed(() => {
    const products = this.products().filter(product => this.pickedProducts().has(product.id));
    const currency = this.createValues().items[0]?.currency ?? products[0]?.currency;
    return products.length > 0 && this.pickerSelectionCount() <= this.pickerLimit
      && products.every(product => product.currency === currency && !this.addedProductIds().has(product.id));
  });

  private createLine(productId: string, title: string, unitCents: number, currency: string, quantity = 1, customItem: CustomOrderItem | null = null) {
    return this.fb.nonNullable.group({
      productId, title, unitCents, currency,
      customItem: this.fb.control(customItem),
      quantity: [quantity, [Validators.required, control =>
        Number.isSafeInteger(control.value) && control.value > 0 ? null : { quantity: true }]],
    });
  }

  openProductPicker(): void {
    this.pickerAnnouncement.set('');
    this.productQuery.set('');
    this.productSearchBy.set('all');
    this.setPickerFilter('');
    this.onlyPicked.set(false);
    this.pickedProducts.set(new Set());
    this.pickerOpen.set(true);
  }

  pickProduct(id: string, checked: boolean): void {
    if (this.addedProductIds().has(id)) return;
    this.pickedProducts.update(previous => {
      const next = new Set(previous);
      if (!checked) next.delete(id);
      else if (this.addedProductIds().size + next.size < this.pickerLimit) next.add(id);
      if (!next.size && !this.addedProductIds().size) this.onlyPicked.set(false);
      return next;
    });
  }

  addPickedProducts(): void {
    if (!this.canAddPicked()) return;
    const count = this.pickedProducts().size;
    for (const product of this.products()) {
      if (this.pickedProducts().has(product.id)) {
        this.createForm.controls.items.push(this.createLine(product.id, product.name, product.basePriceCents, product.currency));
      }
    }
    this.pickedProducts.set(new Set());
    this.pickerOpen.set(false);
    this.pickerAnnouncement.set(count === 1 ? 'Se agregó 1 producto' : `Se agregaron ${count} productos`);
  }

  openLinePrice(unitCents: number): void {
    this.linePrice.reset((unitCents / 100).toFixed(2).replace('.', ','));
  }

  applyLinePrice(index: number): void {
    if (this.saving() || this.linePrice.invalid) return;
    this.createForm.controls.items.at(index)?.controls.unitCents.setValue(orderPriceCents(this.linePrice.value));
  }

  async openCustomItem(): Promise<void> {
    this.errorMessage.set(null);
    if (!this.orderCurrency()) {
      try {
        await this.loadTenantCurrency();
      } catch {
        this.errorMessage.set('No pudimos consultar la moneda del negocio. Vuelve a intentarlo.');
        return;
      }
    }
    if (!this.createOpen || this.destroyRef.destroyed) return;
    this.customForm.reset();
    this.customOpen.set(true);
  }

  private loadTenantCurrency(): Promise<string> {
    return this.currencyRequest ??= this.tenants.getMe().then(tenant => {
      this.tenantCurrency.set(tenant.currency);
      this.tenantCountry.set(tenant.country ?? '');
      return tenant.currency;
    }).finally(() => { this.currencyRequest = undefined; });
  }

  addCustomItem(): void {
    const { title, price, quantity, taxable, physical } = this.customForm.getRawValue();
    const currency = this.orderCurrency();
    const weightGrams = this.customWeightGrams();
    if (this.customForm.invalid || weightGrams === null || !currency) return;
    const unitCents = orderPriceCents(price);
    this.createForm.controls.items.push(this.createLine('', title.trim(), unitCents, currency, quantity, {
      taxable, physical, ...(weightGrams ? { weightGrams } : {}),
    }));
    this.customOpen.set(false);
  }

  customWeightGrams(): number | null {
    const { physical, weight, weightUnit } = this.customForm.getRawValue();
    const value = weight.trim();
    if (!physical || !value) return 0;
    if (!/^\d+(?:[.,]\d{1,3})?$/.test(value)) return null;
    const grams = Number(value.replace(',', '.')) * GRAMS_PER_WEIGHT_UNIT[weightUnit];
    return grams >= 0 && grams <= 2_147_483_647 ? Math.round(grams) : null;
  }

  customItemLabel(item: CustomOrderItem): string {
    const kind = item.physical ? 'Producto físico' : 'Artículo no físico';
    const tax = item.taxable ? 'Sujeto a impuestos' : 'Sin impuestos';
    return item.weightGrams ? `${kind} · ${tax} · ${item.weightGrams} g` : `${kind} · ${tax}`;
  }


  readonly filteredOrders = computed(() => {
    const status = this.statusFilter();
    const list = this.orders();
    if (status === 'ALL') return list;
    return list.filter((order) => order.status === status);
  });

  readonly kanbanBoard = computed(() => {
    const list = this.filteredOrders();
    const allColumns = [...this.columns, { id: 'CANCELLED' as const, label: 'Cancelado' }];
    const visibleColumns = this.statusFilter() !== 'ALL'
      ? allColumns.filter(column => column.id === this.statusFilter())
      : allColumns.filter(column => column.id !== 'CANCELLED' || list.some(order => order.status === 'CANCELLED'));
    return visibleColumns.map((column) => ({
      ...column,
      orders: list.filter((order) => order.status === column.id),
    }));
  });

  constructor() {
    this.destroyRef.onDestroy(() => clearTimeout(this.contactTimer));
    this.createForm.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      if (this.errorMessage() === 'Revisa el producto y la cantidad antes de crear el pedido.' && this.createForm.valid) this.errorMessage.set(null);
    });
    if (this.createOpen) {
      void this.loadProducts();
      void this.loadTenantCurrency().catch(() => undefined);
      return;
    }
    let initialized = false;
    let previousFilters = '';
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe(params => {
      const state = readOrderList(params);
      this.tab.set(state.tab);
      this.view.set(this.scope ? 'table' : state.view);
      this.query.set(state.query);
      this.statusFilter.set(this.scope || state.status === 'DRAFT' ? 'ALL' : state.status);
      const filters = JSON.stringify([state.tab, state.query, state.status]);
      if (initialized && filters !== previousFilters) void this.load(true);
      previousFilters = filters;
      initialized = true;
    });
    this.destroyRef.onDestroy(() => clearTimeout(this.searchTimer));
    void this.bootstrap();
  }

  async bootstrap(): Promise<void> {
    this.loading.set(true);
    this.loadFailed.set(false);
    this.errorMessage.set(null);
    try {
      if (this.scope === 'abandoned') {
        await this.load();
      } else {
        const provider = await this.api.getPaymentProvider();
        this.mockMode.set(provider.mockMode);
        await this.load();
      }
      const orderId = this.route.snapshot.queryParamMap.get('orderId');
      if (orderId) {
        await this.openOrder(orderId);
      }
    } catch {
      this.loadFailed.set(true);
      this.errorMessage.set('No pudimos cargar pedidos.');
    } finally {
      this.loading.set(false);
    }
  }

  async load(keepControls = false): Promise<void> {
    const request = ++this.listRequest;
    this.refreshing.set(keepControls);
    this.loading.set(!keepControls);
    this.loadFailed.set(false);
    this.errorMessage.set(null);
    try {
      const q = this.query() || undefined;
      const orders = await this.api.list(this.scope ? { scope: this.scope, q } : {
          scope: 'orders',
          tab: this.tab(),
          q,
          status:
            this.tab() === 'all' && this.statusFilter() !== 'ALL'
              ? (this.statusFilter() as OrderStatus)
              : undefined,
        });
      if (request !== this.listRequest) return;
      this.orders.set(orders);
      if (!this.scope && !this.hasFilters()) {
        const hasHistory = orders.length > 0 || this.tab() === 'all'
          ? orders.length > 0
          : await this.api.list({ scope: 'orders', tab: 'all' }).then(history => history.length > 0, () => null);
        if (request === this.listRequest) this.hasOrderHistory.set(hasHistory);
      }
    } catch {
      if (request === this.listRequest) this.loadFailed.set(true);
    } finally {
      if (request === this.listRequest) {
        this.loading.set(false);
        this.refreshing.set(false);
      }
    }
  }

  async loadProducts(): Promise<void> {
    this.productsLoading.set(true);
    this.productsFailed.set(false);
    try {
      this.products.set(
        (await this.api.listProducts()).filter((item) => item.isAvailable),
      );
    } catch {
      this.productsFailed.set(true);
    } finally {
      this.productsLoading.set(false);
    }
  }

  setTab(tab: TabMode): void {
    this.cancelSearch();
    this.updateList({ pestana: tab === 'all' ? 'todos' : null, estado: null, q: this.query() || null });
  }

  setView(view: ViewMode): void {
    this.cancelSearch();
    this.updateList({ vista: view === 'table' ? null : view, q: this.query() || null });
  }

  onSearch(value: string): void {
    this.query.set(value.slice(0, 200));
    this.cancelSearch();
    this.searchTimer = setTimeout(() => this.updateList({ q: this.query() || null }, true), 300);
  }

  onStatusFilter(value: string): void {
    this.cancelSearch();
    this.updateList({ pestana: 'todos', estado: value === 'ALL' ? null : value, q: this.query() || null });
  }

  removeSearch(): void {
    this.cancelSearch();
    this.updateList({ q: null });
  }

  removeStatusFilter(): void {
    this.cancelSearch();
    this.updateList({ estado: null, q: this.query() || null });
  }

  clearFilters(): void {
    this.cancelSearch();
    this.updateList({ q: null, estado: null });
  }

  private cancelSearch(): void {
    clearTimeout(this.searchTimer);
  }

  private updateList(queryParams: Record<string, string | null>, replaceUrl = false): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams, queryParamsHandling: 'merge', replaceUrl });
  }

  openCreate(): void {
    if (this.scope === 'abandoned') return;
    void this.router.navigate(['/orders/drafts/new']);
  }

  closeCreate(): void {
    if (this.saving()) return;
    this.discardCreateOpen.set(false);
    void this.router.navigate(['/orders/drafts'], { replaceUrl: true });
  }

  requestCloseCreate(): void {
    if (this.draftPending()) {
      this.discardCreateOpen.set(true);
    } else {
      this.closeCreate();
    }
  }

  async createOrder(): Promise<void> {
    if (this.saving() || !this.createOpen) return;
    if (this.createForm.invalid) {
      this.createForm.markAllAsTouched();
      this.errorMessage.set('Revisa el producto y la cantidad antes de crear el pedido.');
      this.host.nativeElement.querySelector<HTMLElement>('[formControlName].ng-invalid')?.focus();
      return;
    }
    const summary = this.createSummary();
    if (!summary) {
      this.errorMessage.set('Revisa las cantidades y el importe del pedido.');
      return;
    }

    this.saving.set(true);
    this.errorMessage.set(null);
    try {
      const values = this.createForm.getRawValue();
      const order = await this.api.create({
        customerName: values.customerName.trim() || undefined,
        customerPhone: values.customerPhone.trim() || undefined,
        currency: summary.currency,
        items: values.items.map(item => ({
          ...(item.productId ? { productId: item.productId } : {}),
          title: item.title,
          quantity: item.quantity,
          unitCents: item.unitCents,
          ...(item.customItem ? { customItem: item.customItem } : {}),
        })),
        createPaymentLink: false,
      });
      await this.router.navigate(['/orders/drafts'], { queryParams: { orderId: order.id }, replaceUrl: true });
      this.notifications.success('Borrador guardado');
    } catch {
      this.errorMessage.set('No se pudo crear el pedido.');
    } finally {
      this.saving.set(false);
    }
  }

  async openOrder(orderId: string): Promise<void> {
    const request = ++this.detailRequest;
    this.detailId.set(orderId);
    this.selected.set(null);
    this.detailLoading.set(true);
    this.detailFailed.set(false);
    this.errorMessage.set(null);
    this.notifications.clear();
    this.trackingDraft.set('');
    this.reconcileDraft.set('');
    try {
      const order = await this.api.get(orderId);
      if (request === this.detailRequest) {
        this.selected.set(order);
        this.trackingDraft.set(order.trackingCode ?? '');
      }
    } catch {
      if (request === this.detailRequest) this.detailFailed.set(true);
    } finally {
      if (request === this.detailRequest) this.detailLoading.set(false);
    }
  }

  closeDetail(): void {
    if (this.saving()) return;
    ++this.detailRequest;
    this.selected.set(null);
    this.detailLoading.set(false);
    this.detailFailed.set(false);
  }

  async createLink(order: OrderDto): Promise<void> {
    if (this.saving() || !this.canCollect(order)) return;
    this.saving.set(true);
    try {
      const updated = await this.api.createPaymentLink(
        order.id,
        Boolean(order.conversationId),
      );
      this.selected.set(updated);
      this.notifications.success('Enlace de pago generado');
      await this.load();
    } catch {
      this.errorMessage.set('No pudimos generar el enlace de pago. Inténtalo de nuevo.');
    } finally {
      this.saving.set(false);
    }
  }

  private readonly auth = inject(AuthApiService);
  readonly canReviewManualPayments = () => this.auth.isManager();

  manualPaymentLabel(provider: string): string | null {
    switch (provider) {
      case 'yape_qr': return 'Yape por QR';
      case 'plin_qr': return 'Plin por QR';
      case 'bank_transfer': return 'Transferencia bancaria';
      default: return null;
    }
  }

  canCollect(order: OrderDto): boolean {
    return order.paymentState !== 'manual_review' && (order.status === 'DRAFT' || order.status === 'PENDING_PAYMENT');
  }

  async simulatePay(order: OrderDto): Promise<void> {
    const payment = order.payments.find((item) => item.status === 'PENDING');
    if (!payment) return;
    this.saving.set(true);
    try {
      await this.api.simulatePayment(payment.id);
      this.notifications.success('Pago de prueba registrado');
      await this.load();
      this.selected.set(await this.api.get(order.id));
    } catch {
      this.errorMessage.set('No se pudo simular el pago.');
    } finally {
      this.saving.set(false);
    }
  }

  async advance(order: OrderDto, status: OrderStatus): Promise<void> {
    const trackingCode = this.trackingDraft().trim();
    if (status === 'SHIPPED' && this.needsTracking(order) && !trackingCode) {
      this.errorMessage.set('Ingresa el código de seguimiento antes de marcar el envío.');
      return;
    }
    this.saving.set(true);
    this.errorMessage.set(null);
    try {
      const updated = await this.api.updateStatus(order.id, status, status === 'SHIPPED' ? trackingCode : undefined);
      this.selected.set(updated);
      this.trackingDraft.set('');
      await this.load();
    } catch (error) {
      this.errorMessage.set(this.apiMessage(error) ?? 'Transición de estado no permitida.');
    } finally {
      this.saving.set(false);
    }
  }

  async saveTracking(order: OrderDto): Promise<void> {
    await this.advance(order, 'SHIPPED');
  }

  async reconcile(order: OrderDto): Promise<void> {
    this.saving.set(true);
    this.errorMessage.set(null);
    try {
      const result = await this.api.reconcile(order.id, this.reconcileDraft().trim() || undefined);
      this.notifications.success(`Mercado Pago ${result.reference}: ${this.providerStatusLabel(result.providerStatus)}.`);
      this.reconcileDraft.set('');
      await this.load();
      this.selected.set(await this.api.get(order.id));
    } catch (error) {
      this.errorMessage.set(this.apiMessage(error) ?? 'No se pudo conciliar el pago.');
    } finally {
      this.saving.set(false);
    }
  }

  async openEmailPreview(order: OrderDto): Promise<void> {
    this.errorMessage.set(null);
    try {
      const preview = await this.api.emailPreview(order.id);
      // Server-rendered email with escaped buyer data; shown in a sandboxed iframe without scripts.
      this.emailPreview.set({ ...preview, safeHtml: this.sanitizer.bypassSecurityTrustHtml(preview.html) });
    } catch (error) {
      this.errorMessage.set(this.apiMessage(error) ?? 'No pudimos generar la vista previa del correo.');
    }
  }

  closeEmailPreview(): void {
    this.emailPreview.set(null);
  }

  isPickup(order: OrderDto): boolean {
    return order.delivery?.mode === 'PICKUP';
  }

  needsTracking(order: OrderDto): boolean {
    return order.channel === 'WEB' && Boolean(order.delivery) && !this.isPickup(order);
  }

  deliveryPlace(order: OrderDto): string {
    const d = order.delivery;
    if (!d) return '';
    return [d.address, d.district, d.province, d.department].filter(Boolean).join(', ');
  }

  private providerStatusLabel(status: string): string {
    const labels: Record<string, string> = {
      processed: 'pago aprobado',
      action_required: 'esperando acción del comprador',
      processing: 'en proceso',
      failed: 'pago rechazado',
      canceled: 'cancelado',
      expired: 'vencido',
      refunded: 'reembolsado',
    };
    return labels[status] ?? status;
  }

  private apiMessage(error: unknown): string | null {
    if (error instanceof HttpErrorResponse && error.status >= 400 && error.status < 500) {
      const message = error.error?.message;
      if (typeof message === 'string') return message;
      if (Array.isArray(message) && typeof message[0] === 'string') return message[0];
    }
    return null;
  }

  async copyLink(url: string): Promise<void> {
    this.errorMessage.set(null);
    try {
      await navigator.clipboard.writeText(url);
      this.notifications.success('Enlace copiado');
    } catch {
      this.errorMessage.set('No pudimos copiar el enlace. Abre la página de pago y copia la dirección desde el navegador.');
    }
  }

  formatMoney(cents: number, currency: string): string {
    return new Intl.NumberFormat('es-PE', {
      style: 'currency',
      currency,
    }).format(cents / 100);
  }

  /** Every line is a service: nothing is prepared or shipped, the service is carried out. */
  isServicesOnly(order: OrderDto): boolean {
    return order.items.length > 0 && order.items.every((item) => item.product?.kind === 'SERVICE');
  }

  statusLabel(status: OrderStatus, order?: OrderDto): string {
    if (order && this.isPickup(order)) {
      if (status === 'SHIPPED') return 'Listo para recoger';
      if (status === 'COMPLETED') return 'Entregado';
    }
    if (order && this.isServicesOnly(order)) {
      if (status === 'FULFILLING') return 'Por realizar';
      if (status === 'COMPLETED') return 'Realizado';
    }
    switch (status) {
      case 'DRAFT':
        return 'Borrador';
      case 'PENDING_PAYMENT':
        return order?.paymentState === 'manual_review' ? 'Pago en revisión' : 'Por pagar';
      case 'PAID':
        return 'Pagado';
      case 'FULFILLING':
        return 'Preparando';
      case 'SHIPPED':
        return 'Enviado';
      case 'COMPLETED':
        return 'Completado';
      case 'CANCELLED':
        return this.scope === 'abandoned' && order?.paymentState === 'expired' ? 'Pago vencido' : 'Cancelado';
    }
  }

  listDate(order: OrderDto): string | null {
    return this.scope === 'abandoned' ? order.expiresAt ?? null : order.createdAt;
  }

  paymentLabel(status: string): string {
    switch (status) {
      case 'SUCCEEDED':
        return 'Pagado';
      case 'FAILED':
        return 'Fallido';
      case 'CANCELLED':
        return 'Cancelado';
      default:
        return 'Pendiente';
    }
  }

  nextActions(order: OrderDto): Array<{ status: OrderStatus; label: string }> {
    const pickup = this.isPickup(order);
    const ship: { status: OrderStatus; label: string } = {
      status: 'SHIPPED',
      label: pickup ? 'Listo para recoger' : 'Marcar enviado',
    };
    const services = this.isServicesOnly(order);
    const complete: { status: OrderStatus; label: string } = {
      status: 'COMPLETED',
      label: services ? 'Marcar realizado' : order.delivery ? 'Marcar entregado' : 'Completar',
    };
    const prepare: { status: OrderStatus; label: string } = {
      status: 'FULFILLING',
      label: services ? 'Marcar agendado' : 'Preparar',
    };
    switch (order.status) {
      case 'DRAFT':
        return [{ status: 'CANCELLED', label: 'Cancelar' }];
      case 'PENDING_PAYMENT':
        if (order.paymentState === 'manual_review') {
          if (!this.canReviewManualPayments()) return [];
          return [
            { status: 'PAID', label: 'Confirmar abono' },
            { status: 'CANCELLED', label: 'Cancelar pedido' },
          ];
        }
        return [{ status: 'CANCELLED', label: 'Cancelar' }];
      case 'PAID':
        return order.delivery ? [prepare, ship, complete] : [prepare, complete];
      case 'FULFILLING':
        return order.delivery ? [ship, complete] : [complete];
      case 'SHIPPED':
        return [complete];
      default:
        return [];
    }
  }

  latestPayment(order: OrderDto) {
    return order.payments[0] ?? null;
  }
}
