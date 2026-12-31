import { DsCatalogIndexThumbnailComponent, DsQuantityComponent, DsNotifyDirective, DsToastService } from '@agopify/ui';
import { DsCheckboxComponent, DsMenuComponent, DsModalDirective, DsPageFrameComponent, DsSaveBarComponent, DsSelectComponent } from '@agopify/ui';
import {
  DsCatalogIndexComponent, DsCatalogIndexControlsComponent, DsCatalogIndexQueryDirective,
  DsCatalogIndexSearchComponent, DsCatalogIndexSelectorComponent,
  DsCatalogIndexToolbarComponent, DsCatalogFilterPanelComponent, DsCatalogFilterChipsComponent,
} from '@agopify/ui';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  signal,
} from '@angular/core';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { map, startWith } from 'rxjs';
import { DsButtonComponent, DsLinkComponent } from '@agopify/ui';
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
import { CatalogColumnControlsComponent } from '../../shared/catalog-column-controls.component';
import {
  ORDER_COLUMNS, ORDER_FACETS, ORDER_FACET_KEYS, orderCsv, readOrderFacets, readOrderList,
  type OrderColumn, type OrderFacet, type OrderFacets,
} from './order-list';

type OrderAction = { status: OrderStatus; label: string };

type TabMode = 'new' | 'all';
type PickerFilter = 'categories' | 'collections' | 'status' | 'kind' | 'tags' | 'vendor';
type PickerSearchScope = 'all' | 'name' | 'id' | 'sku' | 'variantId' | 'variantTitle';
type OrderContact = { name: string; phone: string };
const ORDER_PRICE_PATTERN = /^\d{1,7}(?:[.,]\d{1,2})?$/;
const GRAMS_PER_WEIGHT_UNIT = { kg: 1000, g: 1, lb: 453.59237, oz: 28.349523125 } as const;

function orderPriceCents(price: string): number {
  const [whole, decimal = ''] = price.replace(',', '.').split('.');
  return Number(whole) * 100 + Number(decimal.padEnd(2, '0'));
}

const ORDER_STATUS_OPTIONS = [
  { id: 'PENDING_PAYMENT', icon: 'clock' },
  { id: 'PAID', icon: 'check' },
  { id: 'FULFILLING', icon: 'package' },
  { id: 'SHIPPED', icon: 'truck' },
  { id: 'COMPLETED', icon: 'check' },
  { id: 'CANCELLED', icon: 'x' },
] as const;

@Component({
  selector: 'app-orders-page',
  standalone: true,
  imports: [
    DsQuantityComponent, DsNotifyDirective,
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
    RouterLinkActive,
    DsButtonComponent,
    DsLinkComponent,
    DsEmptyStateComponent,
    DsIconComponent,
    DsPageHeaderComponent,
    DsCatalogIndexComponent, DsCatalogIndexControlsComponent, DsCatalogIndexQueryDirective,
    DsCatalogIndexSearchComponent, DsCatalogIndexSelectorComponent,
    DsCatalogIndexToolbarComponent, DsCatalogFilterPanelComponent, DsCatalogFilterChipsComponent,
    CatalogColumnControlsComponent, NgTemplateOutlet,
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
  private readonly injector = inject(Injector);
  private readonly tenants = inject(TenantsApiService);
  private searchTimer: ReturnType<typeof setTimeout> | undefined;
  private contactTimer: ReturnType<typeof setTimeout> | undefined;
  private contactRequest = 0;
  private listRequest = 0;
  private detailRequest = 0;
  private previewCatalogRequest?: Promise<void>;

  readonly scope = this.route.snapshot.data?.['orderScope'] as Exclude<OrderListScope, 'orders'> | undefined;
  readonly detailPage = this.route.snapshot.data?.['orderDetail'] === true;
  get detailListPath() {
    const source = this.route.snapshot.queryParamMap.get('desde');
    return source === 'drafts' ? '/orders/drafts' : source === 'abandoned' ? '/orders/abandoned' : '/orders';
  }

  get detailListTitle() {
    switch (this.detailListPath) {
      case '/orders/drafts': return 'Borradores';
      case '/orders/abandoned': return 'Pedidos abandonados';
      default: return 'Pedidos';
    }
  }

  get detailListFilters() {
    const { desde, orderId, ...filters } = this.route.snapshot.queryParams ?? {};
    return filters;
  }

  readonly createOpen = this.route.snapshot.data?.['createDraft'] === true;
  readonly title = this.scope === 'drafts' ? 'Borradores' : this.scope === 'abandoned' ? 'Pedidos abandonados' : 'Pedidos';
  readonly orders = signal<OrderDto[]>([]);
  readonly products = signal<ProductOption[]>([]);
  readonly productsLoading = signal(false);
  readonly productsFailed = signal(false);
  readonly selected = signal<OrderDto | null>(null);
  readonly internalNote = signal('');
  readonly noteDraft = signal<string | null>(null);
  readonly noteError = signal(false);
  readonly pendingOrderAction = signal<OrderAction | null>(null);
  readonly refundConfirmation = signal(false);
  readonly detailLoading = signal(false);
  readonly detailFailed = signal(false);
  readonly detailId = signal('');
  readonly loading = signal(!this.createOpen && !this.detailPage);
  readonly refreshing = signal(false);
  readonly loadFailed = signal(false);
  readonly hasOrderHistory = signal<boolean | null>(null);
  readonly saving = signal(false);
  readonly tab = signal<TabMode>('new');
  readonly query = signal('');
  readonly statusFilter = signal<OrderStatus | 'ALL'>('ALL');
  readonly mockMode = signal(!this.detailPage && this.scope !== 'abandoned');
  readonly paymentProviderReady = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly trackingDraft = signal('');
  readonly reconcileDraft = signal('');
  readonly emailPreview = signal<{ subject: string; status: string; safeHtml: SafeHtml } | null>(null);
  private readonly sanitizer = inject(DomSanitizer);

  readonly filterPanel = signal<'dimensions' | 'status' | OrderFacet | null>(null);
  readonly orderFacets = signal<OrderFacets>({});
  readonly hideArchived = signal(false);
  readonly statusOptions = computed(() => [
    { value: 'ALL', label: 'Todos los estados', icon: 'list' as const },
    ...ORDER_STATUS_OPTIONS.map(({ id, icon }) => ({ value: id, label: this.statusLabel(id), icon })),
  ].map(option => ({ ...option, selected: option.value === this.statusFilter() })));
  readonly filterPanelLabel = computed(() => {
    const panel = this.filterPanel();
    if (!panel || panel === 'dimensions') return 'Filtrar pedidos';
    return panel === 'status' ? 'Estado del pedido' : ORDER_FACETS[panel].label;
  });
  readonly filterOptions = computed(() => {
    const panel = this.filterPanel();
    if (!panel || panel === 'dimensions') return [
      ...(!this.scope ? [{ value: 'status', label: 'Estado del pedido', icon: 'shoppingBag' as const }] : []),
      ...ORDER_FACET_KEYS.map(value => ({ value, label: ORDER_FACETS[value].label, icon: ORDER_FACETS[value].icon })),
    ];
    const back = { value: 'dimensions', label: 'Volver a los filtros', icon: 'chevronLeft' as const };
    if (panel === 'status') return [back, ...this.statusOptions()];
    const selected = this.orderFacets()[panel];
    return [
      back,
      { value: 'ALL', label: 'Cualquier valor', selected: !selected },
      ...ORDER_FACETS[panel].options.map(option => ({ ...option, selected: option.value === selected })),
    ];
  });
  readonly hasFilters = computed(() => Boolean(this.query().trim() || this.filterChips().length));
  readonly filterChips = computed(() => {
    const status = this.statusFilter();
    const chips = status === 'ALL' ? [] : [{ key: 'status', label: 'Pedido: ' + this.statusLabel(status), removeLabel: 'Quitar filtro de estado' }];
    for (const key of ORDER_FACET_KEYS) {
      const facet = ORDER_FACETS[key];
      const option = facet.options.find(entry => entry.value === this.orderFacets()[key]);
      if (option) chips.push({ key, label: facet.label + ': ' + option.label, removeLabel: 'Quitar filtro: ' + facet.label + ' · ' + option.label });
    }
    if (this.hideArchived()) chips.push({ key: 'hideArchived', label: 'Sin archivados', removeLabel: 'Quitar filtro de archivados' });
    return chips;
  });
  readonly listTabs = [{ id: 'new', label: 'Pendientes' }, { id: 'all', label: 'Todos' }] as const;
  readonly orderRoutes = [
    { path: '/orders', label: 'Pedidos' },
    { path: '/orders/drafts', label: 'Borradores' },
    { path: '/orders/abandoned', label: 'Pedidos abandonados' },
  ] as const;
  readonly listColumns = signal(this.defaultColumns());
  readonly visibleColumns = computed(() => this.listColumns().filter(column => column.shown));
  readonly sort = signal<{ id: OrderColumn | 'order'; direction: 'ascending' | 'descending' }>({
    id: 'date', direction: 'descending',
  });
  readonly viewSettingsChanged = computed(() =>
    this.sort().id !== 'date' || this.sort().direction !== 'descending'
    || this.listColumns().some((column, index) => !column.shown || column.id !== ORDER_COLUMNS[index].id),
  );
  readonly sortColumns = [{ id: 'order', label: 'Pedido' }, ...this.defaultColumns()] as const;
  readonly sortLabel = computed(() => this.sortColumns.find(column => column.id === this.sort().id)?.label ?? 'Fecha');
  readonly sortDirections = computed(() => {
    const id = this.sort().id;
    return [
      { id: 'ascending', label: id === 'date' ? 'Más antiguos primero' : id === 'total' || id === 'items' ? 'De menor a mayor' : 'Ascendente' },
      { id: 'descending', label: id === 'date' ? 'Más recientes primero' : id === 'total' || id === 'items' ? 'De mayor a menor' : 'Descendente' },
    ] as const;
  });
  readonly chosenIds = signal<ReadonlySet<string>>(new Set());
  readonly chosenOrders = computed(() => this.displayOrders().filter(order => this.chosenIds().has(order.id)));
  readonly showOnlySelected = signal(false);
  readonly visibleOrders = computed(() => this.showOnlySelected() ? this.chosenOrders() : this.displayOrders());
  readonly allOrdersChosen = computed(() => this.chosenOrders().length > 0 && this.chosenOrders().length === this.visibleOrders().length);
  readonly exportOpen = signal(false);
  readonly exportSelection = signal(false);

  readonly createForm = this.fb.nonNullable.group({
    items: this.fb.array<ReturnType<OrdersPage['createLine']>>([], Validators.required),
    customerName: [''],
    customerPhone: [''],
  });
  readonly pickerOpen = signal(false);
  readonly productQuery = signal('');
  readonly productSearchBy = signal<PickerSearchScope>('all');
  readonly pickerFilter = signal<PickerFilter | null>(null);
  readonly pickerFilterSelections = signal<Partial<Record<PickerFilter, readonly string[]>>>({});
  readonly onlyPicked = signal(false);
  readonly pickerFilters = [
    { id: 'categories', label: 'Categorías', icon: 'layers' },
    { id: 'collections', label: 'Colecciones', icon: 'layers' },
    { id: 'status', label: 'Estado', icon: 'check' },
    { id: 'kind', label: 'Tipo de producto', icon: 'package' },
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
    const filters = this.pickerActiveFilters();
    const selected = this.pickedProducts();
    const added = this.addedProductIds();
    return this.products().filter(product => {
      if (this.onlyPicked()) return added.has(product.id) || selected.has(product.id);
      if (!filters.every(({ id, values }) => this.productFilterValues(product, id).some(value => values.includes(value)))) return false;
      if (!query) return true;
      const searchBy = this.productSearchBy();
      const variants = product.variants ?? [];
      const fieldsByScope = {
        name: [product.name],
        id: [product.id],
        sku: [product.sku, ...variants.map(variant => variant.sku)],
        variantId: variants.map(variant => variant.id),
        variantTitle: variants.map(variant => (variant.options ?? [
          { value: variant.option1Value }, { value: variant.option2Value }, { value: variant.option3Value },
        ]).map(option => option.value).filter(Boolean).join(' / ')),
      };
      const fields = searchBy === 'all' ? Object.values(fieldsByScope).flat() : fieldsByScope[searchBy];
      return fields.some(field => field?.toLocaleLowerCase('es').includes(query));
    });
  });
  readonly pickerActiveFilters = computed(() => this.pickerFilters.flatMap(filter => {
    const values = this.pickerFilterSelections()[filter.id];
    return values?.length ? [{ ...filter, values }] : [];
  }));
  readonly pickerFilterValues = computed(() => {
    const filter = this.pickerFilter();
    return filter ? [...new Set(this.products().flatMap(product => this.productFilterValues(product, filter)))]
      .sort((a, b) => a.localeCompare(b, 'es')) : [];
  });

  private productFilterValues(product: ProductOption, filter: PickerFilter): string[] {
    switch (filter) {
      case 'collections': return product.collections?.map(collection => collection.title) ?? [];
      case 'status': return product.isAvailable ? ['Activo'] : [];
      case 'kind': return product.kind ? [{ PRODUCT: 'Físico', SERVICE: 'Servicio', DIGITAL: 'Digital' }[product.kind]] : [];
      case 'vendor': return product.vendor ? [product.vendor] : [];
      default: return product[filter] ?? [];
    }
  }

  showPickerFilter(filter: PickerFilter | null): void {
    this.pickerFilter.set(filter);
    afterNextRender(() => {
      this.host.nativeElement.querySelector<HTMLElement>('#order-product-filter:popover-open [data-picker-focus]')?.focus();
    }, { injector: this.injector });
  }

  togglePickerFilterValue(filter: PickerFilter, value: string): void {
    this.pickerFilterSelections.update(selections => {
      const values = selections[filter] ?? [];
      return { ...selections, [filter]: values.includes(value) ? values.filter(item => item !== value) : [...values, value] };
    });
  }

  clearPickerFilters(filter?: PickerFilter): void {
    this.pickerFilterSelections.update(selections => filter ? { ...selections, [filter]: [] } : {});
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
    this.pickerFilter.set(null);
    this.pickerFilterSelections.set({});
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
    const { channel, payment, delivery } = this.orderFacets();
    return this.orders().filter(order =>
      (status === 'ALL' || order.status === status)
      && (!this.hideArchived() || !order.archivedAt)
      && (!channel || order.channel === channel)
      && (!payment || this.listPaymentFilterValue(order) === payment)
      && (!delivery || (order.delivery?.mode ?? 'none') === delivery),
    );
  });

  private listPaymentFilterValue(order: OrderDto): string {
    if (order.paymentState === 'refunded' || order.paymentState === 'inventory_refund_pending') {
      return order.paymentState;
    }
    return order.paymentState === 'manual_review' ? 'manual_review' : this.latestPayment(order)?.status ?? 'none';
  }

  readonly displayOrders = computed(() => {
    const { id, direction } = this.sort();
    return [...this.filteredOrders()].sort((left, right) => {
      const a = this.columnValue(left, id);
      const b = this.columnValue(right, id);
      const delta = typeof a === 'number' && typeof b === 'number'
        ? a - b
        : String(a).localeCompare(String(b), 'es', { numeric: true, sensitivity: 'base' });
      return direction === 'ascending' ? delta : -delta;
    });
  });

  columnValue(order: OrderDto, column: OrderColumn | 'order'): string | number {
    switch (column) {
      case 'order': return order.code;
      case 'date': return Date.parse(this.listDate(order) ?? '') || 0;
      case 'customer': return order.customerName || order.customerPhone || '—';
      case 'channel': return ({ WEB: 'Tienda web', WHATSAPP: 'WhatsApp', INSTAGRAM: 'Instagram', MANUAL: 'Manual' } as Record<string, string>)[order.channel] ?? order.channel;
      case 'total': return order.totalCents;
      case 'payment': return this.listPaymentLabel(order);
      case 'status': return this.statusLabel(order.status, order);
      case 'items': return order.items.reduce((total, item) => total + item.quantity, 0);
      case 'delivery': return order.delivery?.label ?? '—';
    }
  }

  listPaymentLabel(order: OrderDto): string {
    if (order.paymentState === 'refunded') return 'Reembolsado';
    if (order.paymentState === 'inventory_refund_pending') return 'Reembolso pendiente';
    if (order.paymentState === 'inventory_review') return 'Inventario en revisión';
    if (order.paymentState === 'manual_review') return 'En revisión';
    const payment = this.latestPayment(order);
    if (payment) return this.paymentLabel(payment.status);
    return 'Sin registro';
  }

  sortOrders(id: OrderColumn | 'order'): void {
    const current = this.sort();
    this.sort.set({ id, direction: current.id === id && current.direction === 'ascending' ? 'descending' : 'ascending' });
  }

  setSortColumn(id: OrderColumn | 'order'): void {
    this.sort.update(sort => ({ ...sort, id }));
  }

  setSortDirection(direction: 'ascending' | 'descending'): void {
    this.sort.update(sort => ({ ...sort, direction }));
  }

  toggleColumn(id: OrderColumn): void {
    this.listColumns.update(columns => columns.map(column => column.id === id ? { ...column, shown: !column.shown } : column));
  }

  moveColumn({ source, target }: { source: string; target: string }): void {
    this.listColumns.update(columns => {
      const from = columns.findIndex(column => column.id === source);
      const to = columns.findIndex(column => column.id === target);
      if (from === -1 || to === -1 || from === to) return columns;
      const next = [...columns];
      next.splice(to, 0, ...next.splice(from, 1));
      return next;
    });
  }

  resetColumns(): void {
    this.listColumns.set(this.defaultColumns());
    this.sort.set({ id: 'date', direction: 'descending' });
  }

  private defaultColumns() {
    return ORDER_COLUMNS.map(column => ({
      ...column,
      label: column.id === 'date' && this.scope === 'abandoned' ? 'Vencimiento' : column.label,
      shown: true,
    }));
  }

  chooseOrder(id: string, checked: boolean): void {
    this.chosenIds.update(ids => {
      const next = new Set(ids);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
    if (!this.chosenIds().size) this.showOnlySelected.set(false);
  }

  chooseVisibleOrders(checked: boolean): void {
    this.chosenIds.set(new Set(checked ? this.displayOrders().map(order => order.id) : []));
    if (!checked) this.showOnlySelected.set(false);
  }

  openExport(selection = false): void {
    this.exportSelection.set(selection);
    this.exportOpen.set(true);
  }

  exportOrders(): void {
    if (this.loading() || this.refreshing() || this.loadFailed()) return;
    const orders = this.exportSelection() ? this.chosenOrders() : this.displayOrders();
    if (!orders.length) return;
    const content = orderCsv([
      ['Pedido', this.scope === 'abandoned' ? 'Vencimiento' : 'Fecha', 'Cliente', 'Canal', 'Total', 'Moneda', 'Pago', 'Estado del pedido', 'Artículos', 'Entrega'],
      ...orders.map(order => [
        '#' + order.code, this.listDate(order) ?? '', order.customerName ?? '', this.columnValue(order, 'channel'),
        (order.totalCents / 100).toFixed(2), order.currency, this.listPaymentLabel(order),
        this.statusLabel(order.status, order), this.columnValue(order, 'items'), order.delivery?.label ?? '',
      ]),
    ]);
    const url = URL.createObjectURL(new Blob(['\uFEFF', content], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = this.scope === 'drafts' ? 'borradores-agopify.csv' : this.scope === 'abandoned' ? 'pedidos-abandonados-agopify.csv' : 'pedidos-agopify.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.exportOpen.set(false);
  }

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
    if (this.detailPage) {
      this.destroyRef.onDestroy(() => ++this.detailRequest);
      void this.api.getPaymentProvider().then(provider => {
        this.mockMode.set(provider.mockMode);
        this.paymentProviderReady.set(true);
      }, () => undefined);
      this.route.paramMap.pipe(takeUntilDestroyed()).subscribe(params => {
        const id = params.get('orderId');
        if (id) void this.loadDetail(id);
      });
      return;
    }
    let initialized = false;
    let previousFilters = '';
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe(params => {
      const legacyOrderId = params.get('orderId');
      if (legacyOrderId) {
        void this.router.navigate(['/orders', legacyOrderId], {
          queryParams: this.detailRouteQuery(), replaceUrl: true,
        });
        return;
      }
      const state = readOrderList(params);
      this.tab.set(state.tab);
      this.query.set(state.query);
      this.statusFilter.set(this.scope || state.status === 'DRAFT' ? 'ALL' : state.status);
      this.hideArchived.set(params.get('hideArchived') === '1');
      const facets = readOrderFacets(params);
      if (JSON.stringify(facets) !== JSON.stringify(this.orderFacets())) {
        this.orderFacets.set(facets);
        this.chooseVisibleOrders(false);
      }
      const filters = JSON.stringify([state.tab, state.query, state.status, this.hideArchived()]);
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
    } catch {
      this.loadFailed.set(true);
      this.errorMessage.set('No pudimos cargar pedidos.');
    } finally {
      this.loading.set(false);
    }
  }

  async load(keepControls = false): Promise<void> {
    const request = ++this.listRequest;
    this.chooseVisibleOrders(false);
    this.refreshing.set(keepControls);
    this.loading.set(!keepControls);
    this.loadFailed.set(false);
    this.errorMessage.set(null);
    try {
      const q = this.query() || undefined;
      const archiveFilter = this.hideArchived() ? { hideArchived: true } : {};
      const orders = await this.api.list(this.scope ? { scope: this.scope, q, ...archiveFilter } : {
          scope: 'orders',
          tab: this.tab(),
          q,
          ...archiveFilter,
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

  loadPreviewImages(order: OrderDto): void {
    if (!order.items.some(item => item.productId)) return;
    this.previewCatalogRequest ??= this.api.listProducts().then(products => {
      this.products.set(products);
    }).catch(() => {
      this.previewCatalogRequest = undefined;
    });
  }

  setTab(tab: TabMode): void {
    this.cancelSearch();
    this.updateList({ tab: tab === 'all' ? 'all' : null, status: null, q: this.query() || null });
  }

  onSearch(value: string): void {
    this.query.set(value.slice(0, 200));
    this.cancelSearch();
    this.searchTimer = setTimeout(() => this.updateList({ q: this.query() || null }, true), 300);
  }

  onStatusFilter(value: string): void {
    this.cancelSearch();
    this.updateList({ tab: 'all', status: value === 'ALL' ? null : value, q: this.query() || null });
  }

  chooseListFilter(value: string, search: HTMLInputElement, field: HTMLElement): void {
    const panel = this.filterPanel();
    if (!panel) return;
    if (panel === 'dimensions' || value === 'dimensions') {
      const restoreFocus = field.ownerDocument.activeElement !== search;
      if (restoreFocus) search.focus();
      this.filterPanel.set(value as 'dimensions' | 'status' | OrderFacet);
      if (restoreFocus) {
        afterNextRender(() => field.querySelector<HTMLButtonElement>('[data-filter-option]')?.focus(), { injector: this.injector });
      }
      return;
    }
    search.focus();
    this.filterPanel.set(null);
    if (panel === 'status') this.onStatusFilter(value);
    else this.setOrderFacet(panel, value === 'ALL' ? null : value);
  }

  removeListFilter(key: string): void {
    if (key === 'status') this.removeStatusFilter();
    else if (key === 'hideArchived') this.setHideArchived(false);
    else this.setOrderFacet(key as OrderFacet, null);
  }

  setHideArchived(hide: boolean): void {
    this.cancelSearch();
    this.updateList({ hideArchived: hide ? '1' : null, q: this.query() || null });
  }

  private setOrderFacet(key: OrderFacet, value: string | null): void {
    this.cancelSearch();
    this.updateList({ [key]: value, q: this.query() || null });
  }

  onFilterFocusOut(event: FocusEvent, field: HTMLElement): void {
    if (!field.contains(event.relatedTarget as Node | null)) this.filterPanel.set(null);
  }

  onFilterKeydown(event: KeyboardEvent, search: HTMLInputElement, field: HTMLElement): void {
    if (event.defaultPrevented) return;
    if (event.key === 'Escape' && this.filterPanel()) {
      event.preventDefault();
      search.focus();
      this.filterPanel.set(null);
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const direction = event.key === 'ArrowDown' ? 1 : -1;
    const focusOption = () => {
      const options = Array.from(field.querySelectorAll<HTMLButtonElement>('[data-filter-option]'));
      const current = options.indexOf(event.target as HTMLButtonElement);
      const next = current < 0 ? (direction === 1 ? 0 : options.length - 1) : (current + direction + options.length) % options.length;
      options[next]?.focus();
    };
    if (this.filterPanel()) focusOption();
    else {
      this.filterPanel.set('dimensions');
      afterNextRender(focusOption, { injector: this.injector });
    }
  }

  removeSearch(): void {
    this.cancelSearch();
    this.updateList({ q: null });
  }

  removeStatusFilter(): void {
    this.cancelSearch();
    this.updateList({ status: null, q: this.query() || null });
  }

  clearFilters(): void {
    this.cancelSearch();
    this.updateList({ q: null, status: null, channel: null, payment: null, delivery: null, hideArchived: null });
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
      await this.router.navigate(['/orders', order.id], { queryParams: { desde: 'drafts' }, replaceUrl: true });
      this.notifications.success('Borrador guardado');
    } catch {
      this.errorMessage.set('No se pudo crear el pedido.');
    } finally {
      this.saving.set(false);
    }
  }

  detailRouteQuery() {
    return { ...this.detailListFilters, desde: this.scope };
  }

  async navigateToOrder(orderId: string): Promise<void> {
    await this.router.navigate(['/orders', orderId], { queryParams: this.detailRouteQuery() });
  }

  async loadDetail(orderId: string): Promise<void> {
    const request = ++this.detailRequest;
    this.detailId.set(orderId);
    this.pendingOrderAction.set(null);
    this.refundConfirmation.set(false);
    this.noteDraft.set(null);
    this.internalNote.set('');
    this.selected.set(null);
    this.detailLoading.set(true);
    this.detailFailed.set(false);
    this.errorMessage.set(null);
    this.emailPreview.set(null);
    this.trackingDraft.set('');
    this.reconcileDraft.set('');
    try {
      const order = await this.api.get(orderId);
      if (request === this.detailRequest) {
        this.selected.set(order);
        this.internalNote.set(order.internalNote?.text ?? '');
        this.trackingDraft.set(order.trackingCode ?? '');
        this.loadPreviewImages(order);
      }
    } catch {
      if (request === this.detailRequest) this.detailFailed.set(true);
    } finally {
      if (request === this.detailRequest) this.detailLoading.set(false);
    }
  }

  openOrderNote(): void {
    this.noteError.set(false);
    this.noteDraft.set(this.internalNote());
  }

  closeOrderNote(): void {
    if (!this.saving()) this.noteDraft.set(null);
  }

  async saveOrderNote(order: OrderDto): Promise<void> {
    const text = this.noteDraft()?.trim();
    if (text === undefined || text === this.internalNote() || text.length > 2000 || this.saving()) return;
    this.saving.set(true);
    this.noteError.set(false);
    const request = this.detailRequest;
    try {
      const note = await this.api.setInternalNote(order.id, text);
      if (request !== this.detailRequest) return;
      this.internalNote.set(note.text);
      this.noteDraft.set(null);
      this.notifications.success(note.text ? 'Nota guardada' : 'Nota eliminada');
    } catch {
      if (request === this.detailRequest) this.noteError.set(true);
    } finally {
      this.saving.set(false);
    }
  }

  async setArchived(order: OrderDto): Promise<void> {
    if (this.saving()) return;
    this.saving.set(true);
    this.errorMessage.set(null);
    const archived = !order.archivedAt;
    const request = this.detailRequest;
    try {
      const updated = await this.api.setArchived(order.id, archived);
      if (request !== this.detailRequest) return;
      this.selected.set(updated);
      this.notifications.success(archived ? 'Pedido archivado' : 'Pedido restaurado');
    } catch {
      if (request !== this.detailRequest) return;
      this.errorMessage.set(archived ? 'No pudimos archivar el pedido.' : 'No pudimos restaurar el pedido.');
    } finally {
      this.saving.set(false);
    }
  }

  closeDetail(): void {
    if (this.saving()) return;
    void this.router.navigate([this.detailListPath], { queryParams: this.detailListFilters });
  }

  async createLink(order: OrderDto): Promise<void> {
    if (this.saving() || !this.canCollect(order)) return;
    this.saving.set(true);
    const request = this.detailRequest;
    try {
      const updated = await this.api.createPaymentLink(
        order.id,
        Boolean(order.conversationId),
      );
      if (request !== this.detailRequest) return;
      this.selected.set(updated);
      this.notifications.success('Enlace de pago generado');
    } catch {
      if (request !== this.detailRequest) return;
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
    return order.paymentState !== 'manual_review' && order.paymentState !== 'inventory_review' &&
      order.paymentState !== 'inventory_refund_pending' &&
      (order.status === 'DRAFT' || order.status === 'PENDING_PAYMENT');
  }

  canRefundInventory(order: OrderDto): boolean {
    return this.auth.isManager() &&
      (order.paymentState === 'inventory_review' || order.paymentState === 'inventory_refund_pending');
  }

  async refundInventory(order: OrderDto, reconcileOnly = false): Promise<void> {
    if (this.saving() || !this.canRefundInventory(order)) return;
    const request = this.detailRequest;
    this.saving.set(true);
    this.errorMessage.set(null);
    try {
      const updated = reconcileOnly
        ? await this.api.reconcileInventoryRefund(order.id)
        : order.refundedCents
          ? await this.api.refundRemainingInventory(order.id, order.refundedCents)
          : await this.api.refundUnavailableInventory(order.id);
      if (request !== this.detailRequest) return;
      this.selected.set(updated);
      this.refundConfirmation.set(false);
      if (updated.paymentState === 'refunded') this.notifications.success('Reembolso confirmado');
      else if (!reconcileOnly && order.refundedCents) {
        this.errorMessage.set('El saldo sigue pendiente de confirmación. Consulta el reembolso antes de volver a solicitarlo.');
      }
      else if (reconcileOnly) this.notifications.success('El reembolso sigue pendiente de confirmación');
    } catch (error) {
      if (request === this.detailRequest) {
        this.errorMessage.set(this.apiMessage(error) ?? 'No pudimos verificar el reembolso. Vuelve a intentarlo.');
      }
    } finally {
      this.saving.set(false);
    }
  }

  async simulatePay(order: OrderDto): Promise<void> {
    const payment = order.payments.find((item) => item.status === 'PENDING');
    if (!payment) return;
    this.saving.set(true);
    const request = this.detailRequest;
    try {
      await this.api.simulatePayment(payment.id);
      if (request !== this.detailRequest) return;
      this.notifications.success('Pago de prueba registrado');
      const updated = await this.api.get(order.id);
      if (request !== this.detailRequest) return;
      this.selected.set(updated);
    } catch {
      if (request !== this.detailRequest) return;
      this.errorMessage.set('No se pudo simular el pago.');
    } finally {
      this.saving.set(false);
    }
  }

  readonly isFulfillmentAction = ({ status }: OrderAction): boolean =>
    status === 'FULFILLING' || status === 'SHIPPED' || status === 'COMPLETED';

  requestOrderAction(action: OrderAction): void {
    if (this.saving()) return;
    this.errorMessage.set(null);
    this.pendingOrderAction.set(action.status === 'CANCELLED' ? { ...action, label: 'Cancelar pedido' } : action);
  }

  closeOrderAction(): void {
    if (!this.saving()) this.pendingOrderAction.set(null);
  }

  async confirmOrderAction(order: OrderDto, status: OrderStatus): Promise<void> {
    if (this.saving()) return;
    if (await this.advance(order, status)) {
      this.closeOrderAction();
      this.notifications.success('Pedido actualizado');
    }
  }

  async advance(order: OrderDto, status: OrderStatus): Promise<boolean> {
    if (this.saving()) return false;
    const trackingCode = this.trackingDraft().trim();
    if (status === 'SHIPPED' && this.needsTracking(order) && !trackingCode) {
      this.errorMessage.set('Ingresa el código de seguimiento antes de marcar el envío.');
      return false;
    }
    this.saving.set(true);
    this.errorMessage.set(null);
    const request = this.detailRequest;
    try {
      const updated = await this.api.updateStatus(order.id, status, status === 'SHIPPED' ? trackingCode : undefined);
      if (request !== this.detailRequest) return false;
      this.selected.set(updated);
      this.trackingDraft.set(updated.trackingCode ?? '');
      return true;
    } catch (error) {
      if (request === this.detailRequest) {
        this.errorMessage.set(this.apiMessage(error) ?? 'Transición de estado no permitida.');
      }
      return false;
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
    const request = this.detailRequest;
    try {
      const result = await this.api.reconcile(order.id, this.reconcileDraft().trim() || undefined);
      if (request !== this.detailRequest) return;
      this.notifications.success(`Mercado Pago ${result.reference}: ${this.providerStatusLabel(result.providerStatus)}.`);
      this.reconcileDraft.set('');
      const updated = await this.api.get(order.id);
      if (request !== this.detailRequest) return;
      this.selected.set(updated);
    } catch (error) {
      if (request !== this.detailRequest) return;
      this.errorMessage.set(this.apiMessage(error) ?? 'No se pudo conciliar el pago.');
    } finally {
      this.saving.set(false);
    }
  }

  async openEmailPreview(order: OrderDto): Promise<void> {
    this.errorMessage.set(null);
    const request = this.detailRequest;
    try {
      const preview = await this.api.emailPreview(order.id);
      if (request !== this.detailRequest) return;
      // Server-rendered email with escaped buyer data; shown in a sandboxed iframe without scripts.
      this.emailPreview.set({ ...preview, safeHtml: this.sanitizer.bypassSecurityTrustHtml(preview.html) });
    } catch (error) {
      if (request !== this.detailRequest) return;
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

  async copyOrderReference(order: OrderDto): Promise<void> {
    this.errorMessage.set(null);
    try {
      await navigator.clipboard.writeText('#' + order.code);
      this.notifications.success('Número de pedido copiado');
    } catch {
      this.errorMessage.set('No pudimos copiar el número. Puedes seleccionarlo en el encabezado.');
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
        return 'Pendiente de confirmación';
      case 'PAID':
        return 'Por preparar';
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

  paymentRecordLabel(order: OrderDto, payment: OrderDto['payments'][number]): string {
    if (payment.status === 'SUCCEEDED' &&
        (order.paymentState === 'refunded' || order.paymentState === 'inventory_refund_pending')) {
      return this.listPaymentLabel(order);
    }
    return this.paymentLabel(payment.status);
  }

  orderSubtotal(order: OrderDto): number {
    return order.items.reduce((sum, item) => sum + item.totalCents, 0);
  }

  orderPaidTotal(order: OrderDto): number | null {
    const payment = order.payments.find(item => item.status === 'SUCCEEDED' && item.currency === order.currency);
    return payment?.amountCents ?? null;
  }

  orderPaymentLabel(order: OrderDto): string {
    if (order.paymentState === 'refunded' || order.paymentState === 'inventory_refund_pending') {
      return this.listPaymentLabel(order);
    }
    if (order.paymentState === 'inventory_review') return 'Pago recibido · Inventario en revisión';
    if (order.paymentState === 'manual_review') return 'Pago en revisión';
    if (this.orderPaidTotal(order) !== null || ['PAID', 'FULFILLING', 'SHIPPED', 'COMPLETED'].includes(order.status)) return 'Pagado';
    if (order.status === 'CANCELLED') return 'Cobro cerrado';
    const payment = this.latestPayment(order);
    return payment ? 'Pago: ' + this.paymentLabel(payment.status).toLowerCase() : 'Sin cobro registrado';
  }

  orderActivity(order: OrderDto) {
    const events: Array<{
      id: string;
      date: string;
      label: string;
      payment?: OrderDto['payments'][number];
    }> = order.payments.map(payment => ({
      id: payment.id,
      date: payment.createdAt,
      label: 'Registro de cobro · ' + this.formatMoney(payment.amountCents, payment.currency),
      payment,
    }));
    if (order.archivedAt) events.push({ id: 'archived', date: order.archivedAt, label: 'Pedido archivado' });
    if (order.completedAt) events.push({ id: 'completed', date: order.completedAt, label: 'Pedido completado' });
    if (order.shippedAt) events.push({ id: 'shipped', date: order.shippedAt, label: this.isPickup(order) ? 'Listo para recoger' : 'Pedido enviado' });
    if (order.preparationStartedAt) events.push({
      id: 'preparation-started',
      date: order.preparationStartedAt,
      label: this.isServicesOnly(order) ? 'Servicio agendado' : 'Preparación iniciada',
    });
    events.push({ id: 'created', date: order.createdAt, label: 'Pedido creado' });
    return events.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  }

  nextActions(order: OrderDto): OrderAction[] {
    if (order.paymentState === 'inventory_refund_pending') return [];
    if (order.paymentState === 'inventory_review' &&
        (order.status === 'DRAFT' || order.status === 'PENDING_PAYMENT')) {
      return [{ status: 'PAID', label: 'Confirmar pedido' }];
    }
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
