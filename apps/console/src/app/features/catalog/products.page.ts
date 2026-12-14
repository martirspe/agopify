import {
  DsCatalogFilterSearchComponent,
  DsCatalogIndexComponent,
  DsCatalogIndexControlsComponent,
  DsCatalogIndexSelectorComponent,
  DsCatalogIndexThumbnailComponent,
  DsCatalogIndexToolbarComponent,
} from '@agopify/ui';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  Injector,
  inject,
  linkedSignal,
  signal,
  viewChildren,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators, type AbstractControl } from '@angular/forms';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, convertToParamMap, Router, RouterLink } from '@angular/router';
import { distinctUntilChanged, map, startWith } from 'rxjs';
import { DsRichEditorComponent, RICH_TEXT_PREFIX, DsNotifyDirective, DsLinkComponent, DsToastComponent, DsToastService } from '@agopify/ui';
import {
  DsButtonComponent,
  DsChipInputComponent,
  DsCheckboxComponent,
  DsQuantityComponent,
  DsConfirmService,
  DsDisclosureComponent,
  DsEmptyStateComponent,
  DsFormSectionComponent,
  DsIconComponent,
  DsMenuComponent,
  DsModalDirective,
  DsPageHeaderComponent,
  DsSaveBarComponent,
  DsSelectComponent,
} from '@agopify/ui';
import {
  CatalogApiService,
  ShippingPackage,
  CatalogAttribute,
  CatalogCategory,
  CatalogContentField,
  CatalogFieldAction,
  CollectionDto,
  ComponentInput,
  MediaInput,
  ProductChannelKind,
  ProductDetails,
  ProductDto,
  ProductContentPolicy,
  ProductKind,
  ProductMetafield,
  ProductStatus,
  ServiceMode,
  UpdateProductPayload,
} from '../../core/api/catalog-api.service';
import { ShippingUnitInputDirective } from './shipping-unit-input.directive';
import { CatalogMetafieldsEditorComponent } from './catalog-metafields-editor.component';
import { ConsoleRailTooltipDirective } from '../../layout/console-rail-tooltip.directive';
import { IntegrationsStateService } from '../../core/integrations/integrations-state.service';
import { AuthApiService } from '../../core/auth/auth-api.service';
import { ConsoleAssistantApiService } from '../../core/api/console-assistant-api.service';
import { StoreApiService } from '../../core/api/store-api.service';
import { resizeImage } from '../../core/media/resize-image';
import { productCompleteness } from './product-completeness';

import {
  CombinationDraft,
  VariantAxis,
  generateCombinations,
  orderVariantDrafts,
  isColorAxisName,
  readOptions,
  keyOf,
} from './variant-combinations';
import { CatalogFacet, CatalogListState, catalogCsv, catalogFacetKeys, catalogFacetValues, catalogInventoryOptions, catalogSortOptions, catalogStock, filterCatalog } from './catalog-list';
import { CatalogColumnControlsComponent } from '../../shared/catalog-column-controls.component';
import { CatalogColumnDragDirective } from '../../shared/catalog-column-drag.directive';
import { moveCatalogColumn, orderCatalogColumns } from '../../shared/catalog-column-order';
import { normalizeProductFilterParams, productFilterUrlMigration } from './product-filter-params';
type VariantDraft = CombinationDraft;
type VariantRow = { variant: VariantDraft; index: number; key: string };

type FaqDraft = { question: string; answer: string };

export type KindFilter = 'all' | 'products' | 'services' | 'digital';
type FilterPanelId = 'closed' | 'dimensions' | 'status' | 'kind' | 'inventory' | 'publication' | CatalogFacet;
const FILTER_OPTION_SELECTOR = '#catalog-filter-panel [data-filter-option]';
const COLUMN_SORTS = {
  product: ['name', 'name-desc'],
  inventory: ['stock', 'stock-desc'],
  kind: ['kind', 'kind-desc'],
  vendor: ['vendor', 'vendor-desc'],
  created: ['oldest', 'newest'],
  updated: ['updated-asc', 'updated-desc'],
} as const;
const DEFAULT_HIDDEN_COLUMNS = ['created', 'updated'];
const RESET_LIST_FILTERS = {
  q: null, kind: null, status: null, publication: null, inventory: null, hideArchived: null, page: null,
  vendor: null, tag: null, category: null, collection: null, brand: null,
};
const VIEW_DEFAULTS = { ...RESET_LIST_FILTERS, sort: null, columns: null, hideColumns: null, showColumns: null, pageSize: null };
type ViewParams = Partial<Record<keyof typeof VIEW_DEFAULTS, string | string[] | null>>;
type SavedCatalogView = { id: string; name: string; params: ViewParams };
const KIND_FILTERS: KindFilter[] = ['all', 'products', 'services', 'digital'];
const CREATE_KINDS = new Map<string, ProductKind>([
  ['fisico', 'PRODUCT'], ['digital', 'DIGITAL'], ['servicio', 'SERVICE'],
]);
const MAX_FAQS = 10;
const PUBLICATION_CHANNELS: ReadonlyArray<{ id: ProductChannelKind; label: string; field: 'channelWhatsapp' | 'channelInstagram' | 'channelStore' }> = [
  { id: 'WHATSAPP', label: 'WhatsApp', field: 'channelWhatsapp' },
  { id: 'INSTAGRAM', label: 'Instagram', field: 'channelInstagram' },
  { id: 'STORE', label: 'Tienda web', field: 'channelStore' },
];

type MediaDraft = { url: string; kind: 'image' | 'related'; alt: string; caption: string };

const MAX_MEDIA = 12;
const SHORT_DESCRIPTION_LIMIT = 300;
/** Swatches aligned to Shopify Admin color chips (Sandalias). */
const COLOR_SWATCHES: Record<string, string> = {
  negro: '#1a1a1a',
  blanco: '#f5f5f5',
  gris: '#8a8a8a',
  beige: '#ead8ab',
  marrón: '#9a5630',
  marron: '#9a5630',
  azul: '#2a6bbf',
  rojo: '#c62828',
  verde: '#2f7d4a',
  rosa: '#e38bb5',
  dorado: '#c9a227',
  amarillo: '#e6c200',
  naranja: '#e67e22',
  morado: '#7c3aed',
  violeta: '#7c3aed',
  multicolor: 'conic-gradient(#ef4444, #eab308, #22c55e, #3b82f6, #ef4444)',
};

const lines = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 20);

function normalizeAttributeValues(
  raw: Record<string, string | string[]> | null | undefined,
): Record<string, string[]> {
  if (!raw) return {};
  const out: Record<string, string[]> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (Array.isArray(value)) {
      const list = [...new Set(value.map((item) => String(item).trim()).filter(Boolean))];
      if (list.length) out[key] = list;
    } else if (typeof value === 'string' && value.trim()) {
      out[key] = [value.trim()];
    }
  }
  return out;
}

function normalizeCatalogSearch(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es');
}

function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function kgFromGrams(grams: number | null | undefined): number | null {
  if (grams == null) return null;
  return Math.round((grams / 1000) * 1000) / 1000;
}

function gramsFromKg(kg: number | null | undefined): number | null {
  if (kg === null || kg === undefined || String(kg) === '') return null;
  const n = Number(kg);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 1000);
}

function cmFromMm(mm: number | null | undefined): number | null {
  if (mm == null) return null;
  return Math.round((mm / 10) * 10) / 10;
}

function mmFromCm(cm: number | null | undefined): number | null {
  if (cm === null || cm === undefined || String(cm) === '') return null;
  const n = Number(cm);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 10);
}

function normalizeMetafieldDrafts(
  raw: ProductMetafield[] | null | undefined,
): ProductMetafield[] {
  if (!raw?.length) return [];
  const out: ProductMetafield[] = [];
  for (const item of raw) {
    const key = slugify(item.key).replace(/-/g, '_').slice(0, 64);
    const value = item.value.trim().slice(0, 2000);
    if (!key || !value) continue;
    const namespace = item.namespace?.trim().slice(0, 64) || undefined;
    out.push(namespace ? { key, namespace, value } : { key, value });
    if (out.length >= 50) break;
  }
  return out;
}

function toCents(amount: number): number {
  return Math.round(amount * 100);
}

@Component({
  selector: 'app-products-page',
  standalone: true,
  imports: [
    DsCatalogFilterSearchComponent,
    DsCatalogIndexComponent,
    DsCatalogIndexControlsComponent,
    DsCatalogIndexSelectorComponent,
    DsCatalogIndexThumbnailComponent,
    DsCatalogIndexToolbarComponent,
    DatePipe,
    NgTemplateOutlet,
    DsNotifyDirective,
    CatalogColumnControlsComponent,
    CatalogColumnDragDirective,
    DsLinkComponent,
    DsToastComponent,
    DsCheckboxComponent,
    CatalogMetafieldsEditorComponent,
    DsQuantityComponent,
    ShippingUnitInputDirective,
    ConsoleRailTooltipDirective,
    DsSelectComponent,
    DsRichEditorComponent,
    DsFormSectionComponent,
    DsDisclosureComponent,
    DsSaveBarComponent,
    ReactiveFormsModule,
    FormsModule,
    RouterLink,
    DsButtonComponent,
    DsChipInputComponent,
    DsEmptyStateComponent,
    DsIconComponent,
    DsMenuComponent,
    DsModalDirective,
    DsPageHeaderComponent,
  ],
  templateUrl: './products.page.html',
  styleUrl: './products.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductsPage {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly maxMedia = MAX_MEDIA;
  readonly variantPageCount = computed(() => Math.max(1, Math.ceil(this.matchingVariants().length / 25)));
  private readonly notifications = inject(DsToastService);
  private readonly api = inject(CatalogApiService);
  private readonly auth = inject(AuthApiService);
  readonly canManageContentPolicy = () => this.auth.isManager();
  readonly contentPolicy = signal<ProductContentPolicy | null>(null);
  readonly contentPolicyOpen = signal(false);
  readonly contentPolicyLoading = signal(false);
  readonly contentPolicyError = signal('');
  private contentPolicyRequest = 0;
  readonly sourceManagedFields = computed(() => {
    const policy = this.contentPolicy();
    return new Set(policy?.fields.filter(item => item.sourceAvailable &&
      (item.mode === 'source' || (item.mode === 'inherit' && policy.defaultMode === 'source')),
    ).map(item => item.field));
  });
  readonly contentPolicySummary = computed(() => {
    const policy = this.contentPolicy();
    if (!policy) return '';
    const mode = policy.defaultMode === 'source' ? 'Sigue el origen' : 'Conserva las ediciones de Agopify';
    return `${policy.sourceName} · ${mode}`;
  });
  readonly contentFieldLabels: Record<CatalogContentField, string> = {
    name: 'Título',
    descriptionShort: 'Descripción breve',
    descriptionFull: 'Descripción',
    brand: 'Marca',
    categories: 'Categorías importadas',
  };
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  private readonly confirmDialog = inject(DsConfirmService);
  private readonly integrations = inject(IntegrationsStateService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly storeActive = computed(() => this.integrations.isActive('store'));
  readonly products = signal<ProductDto[]>([]);
  readonly hasPhysicalProducts = computed(() =>
    this.products().some(product => product.kind === 'PRODUCT' && product.status !== 'ARCHIVED'),
  );
  readonly bookableProductId = signal<string | null>(null);
  readonly listState = toSignal(
    this.route.queryParamMap.pipe(
      map(normalizeProductFilterParams),
      map((params): CatalogListState => {
        const value = params.get('kind') as KindFilter | null;
        const oneOf = <T extends string>(key: string, values: readonly T[], fallback: T): T => values.includes(params.get(key) as T) ? params.get(key) as T : fallback;
        const size = Number(params.get('pageSize'));
        const page = Number(params.get('page'));
        return { kind: value && KIND_FILTERS.includes(value) ? value : 'all', query: (params.get('q') ?? '').slice(0, 200),
          status: oneOf('status', ['all', 'active', 'draft', 'archived', 'available', 'paused'], 'all'),
          publication: oneOf('publication', ['all', 'published', 'unpublished', 'whatsapp', 'instagram', 'no-channels'], 'all'),
          inventory: oneOf('inventory', ['all', ...catalogInventoryOptions.map(option => option.value)] as const, 'all'),
          hideArchived: params.get('hideArchived') === '1',
          facets: Object.fromEntries(catalogFacetKeys.map(key => [key, params.getAll(key)])),
          sort: oneOf('sort', catalogSortOptions.map(option => option.id), 'newest'),
          page: Number.isSafeInteger(page) && page > 0 ? page : 1, pageSize: [25, 50, 100].includes(size) ? size : 25 };
      }),
    ),
    { initialValue: { kind: 'all', query: '', status: 'all', publication: 'all', sort: 'newest', page: 1, pageSize: 25 } as CatalogListState },
  );
  readonly listColumns = [
    { id: 'status', label: 'Estado' },
    { id: 'inventory', label: 'Inventario' },
    { id: 'category', label: 'Categoría' },
    { id: 'channels', label: 'Canales' },
    { id: 'kind', label: 'Tipo de producto' },
    { id: 'vendor', label: 'Proveedor' },
    { id: 'created', label: 'Creado' },
    { id: 'updated', label: 'Actualizado' },
  ] as const;
  private readonly hiddenListColumns = toSignal(this.route.queryParamMap.pipe(
    map(normalizeProductFilterParams),
    map(params => new Set([
      ...(params.get('hideColumns') ?? '').split(','),
      ...DEFAULT_HIDDEN_COLUMNS.filter(column => !params.getAll('showColumns').includes(column)),
    ])),
  ), { initialValue: new Set<string>() });
  private readonly listColumnOrder = toSignal(this.route.queryParamMap.pipe(
    map(normalizeProductFilterParams), map(params => params.get('columns')),
  ), { initialValue: null });
  readonly orderedListColumns = computed(() => orderCatalogColumns(this.listColumns, this.listColumnOrder()));
  readonly listColumnControls = computed(() => this.orderedListColumns().map(column => ({
    ...column,
    shown: this.listColumnVisible(column.id),
  })));
  readonly shownListColumns = computed(() => this.orderedListColumns().filter(column => this.listColumnVisible(column.id)));
  readonly kindFilter = computed(() => this.listState().kind);
  readonly kindOptions: Array<{ id: KindFilter; label: string }> = [
    { id: 'all', label: 'Todos los tipos' },
    { id: 'products', label: 'Físicos' },
    { id: 'services', label: 'Servicios' },
    { id: 'digital', label: 'Digitales' },
  ];
  readonly statusViews: Array<{ id: 'all' | 'active' | 'draft' | 'archived'; label: string }> = [
    { id: 'all', label: 'Todos' },
    { id: 'active', label: 'Activos' },
    { id: 'draft', label: 'Borradores' },
    { id: 'archived', label: 'Archivados' },
  ];
  readonly currentStatusView = computed(() =>
    this.statusViews.find(view => view.id === this.listState().status) ?? this.statusViews[0],
  );
  readonly sortCriteria = [
    { id: 'product', label: 'Nombre del producto' },
    { id: 'inventory', label: 'Inventario' },
    { id: 'kind', label: 'Tipo de producto' },
    { id: 'vendor', label: 'Proveedor' },
    { id: 'created', label: 'Creado' },
    { id: 'updated', label: 'Actualizado' },
  ] as const;
  readonly sortCriterion = computed(() => this.sortCriteria.find(item => this.columnSort(item.id)) ?? this.sortCriteria[4]);
  readonly sortDirections = computed(() => {
    const id = this.sortCriterion().id;
    return id === 'created' || id === 'updated' ? ['Más antiguos primero', 'Más recientes primero']
      : id === 'inventory' ? ['Ascendente', 'Descendente'] : ['A–Z', 'Z–A'];
  });
  private readonly viewSnapshot = toSignal(this.route.queryParamMap.pipe(map(normalizeProductFilterParams), map(params => {
    const snapshot: ViewParams = {};
    for (const key of Object.keys(VIEW_DEFAULTS) as Array<keyof ViewParams>) {
      const values = params.getAll(key);
      if (key !== 'page' && values.length) snapshot[key] = values.length === 1 ? values[0] : values;
    }
    return { id: params.get('view'), params: snapshot };
  })), { initialValue: { id: null, params: {} as ViewParams } });
  readonly savedViews = signal<SavedCatalogView[]>([]);
  readonly activeSavedView = computed(() => this.savedViews().find(view => view.id === this.viewSnapshot().id));
  readonly viewChanged = computed(() => {
    const baseline: ViewParams = this.activeSavedView()?.params ?? {};
    const current = this.viewSnapshot().params;
    return Object.keys(VIEW_DEFAULTS).some(key => {
      const field = key as keyof ViewParams;
      return JSON.stringify(current[field] ?? null) !== JSON.stringify(baseline[field] ?? null);
    });
  });
  readonly namingView = signal(false);
  readonly filterPanel = signal<FilterPanelId>('closed');
  private readonly filterSuggestionQuery = signal('');
  private readonly filterDimensions: Array<{ id: Exclude<FilterPanelId, 'closed' | 'dimensions'>; label: string }> = [
    { id: 'vendor', label: 'Proveedor' },
    { id: 'tag', label: 'Etiqueta' },
    { id: 'status', label: 'Estado' },
    { id: 'category', label: 'Categoría' },
    { id: 'publication', label: 'Canal de ventas' },
    { id: 'kind', label: 'Tipo de producto' },
    { id: 'collection', label: 'Colección' },
    { id: 'brand', label: 'Marca' },
    { id: 'inventory', label: 'Inventario' },
  ];
  readonly kindCounts = computed((): Record<KindFilter, number> => {
    const list = this.products();
    const services = list.filter((product) => product.kind === 'SERVICE').length;
    const digital = list.filter((product) => product.kind === 'DIGITAL').length;
    return { all: list.length, products: list.length - services - digital, services: services, digital: digital };
  });
  readonly statusCounts = computed(() => {
    const list = this.products();
    let active = 0;
    let draft = 0;
    let archived = 0;
    for (const product of list) {
      const status = product.status ?? (product.isAvailable ? 'ACTIVE' : 'DRAFT');
      if (status === 'ACTIVE') active += 1;
      else if (status === 'ARCHIVED') archived += 1;
      else draft += 1;
    }
    return { all: list.length, active: active, draft: draft, archived: archived };
  });
  readonly filteredProducts = computed(() => filterCatalog(this.products(), this.listState()));
  readonly activeListFilters = computed(() => {
    const state = this.listState();
    const filters: Array<{ key: string; label: string }> = [];
    if (state.kind !== 'all') {
      filters.push({
        key: 'kind',
        label: `Tipo es ${this.kindOptions.find((option) => option.id === state.kind)?.label ?? 'Tipo'}`,
      });
    }
    const inventory = catalogInventoryOptions.find(option => option.value === state.inventory);
    if (inventory) filters.push({ key: 'inventory', label: `Inventario: ${inventory.label}` });
    if (state.hideArchived && state.status !== 'archived') filters.push({ key: 'hideArchived', label: 'Sin archivados' });
    if (state.publication !== 'all') {
      const pubLabel =
        state.publication === 'published' ? 'En tienda web'
        : state.publication === 'whatsapp' ? 'En WhatsApp'
        : state.publication === 'instagram' ? 'En Instagram'
        : state.publication === 'no-channels' ? 'Sin canales publicados'
        : 'Ocultos en tienda';
      filters.push({ key: 'publication', label: `Canal es ${pubLabel}` });
    }
    for (const facet of catalogFacetKeys) {
      const values = state.facets?.[facet] ?? [];
      if (!values.length) continue;
      const label = this.filterDimensions.find(dimension => dimension.id === facet)?.label;
      const options = this.facetOptions()[facet];
      filters.push({ key: facet, label: `${label}: ${values.map(value => options.get(value) ?? value).join(', ')}` });
    }
    return filters;
  });
  readonly visibleFilterDimensions = computed(() => {
    const state = this.listState();
    return this.filterDimensions.filter((dimension) => {
      if (dimension.id === 'kind' && state.kind !== 'all') return false;
      if (dimension.id === 'inventory' && state.inventory && state.inventory !== 'all') return false;
      if (dimension.id === 'publication' && state.publication !== 'all') return false;
      return true;
    });
  });
  readonly filterChoices = computed(() => this.filterPanel() === 'dimensions'
    ? this.visibleFilterDimensions()
      .filter(({ label }) => normalizeCatalogSearch(label).includes(this.filterSuggestionQuery()))
      .map(({ id, label }) => ({ value: id, label }))
    : this.filterPanelOptions());
  readonly showFilterPanel = computed(() => this.filterPanel() !== 'closed'
    && (this.filterPanel() !== 'dimensions' || this.filterChoices().length > 0));
  readonly filterPanelTitle = computed(() => {
    return this.filterDimensions.find(dimension => dimension.id === this.filterPanel())?.label ?? 'Filtros';
  });
  readonly activeFacet = computed(() => catalogFacetKeys.find(facet => facet === this.filterPanel()));
  readonly facetOptions = computed(() => {
    const options = { vendor: new Map<string, string>(), tag: new Map<string, string>(),
      category: new Map<string, string>(), collection: new Map<string, string>(), brand: new Map<string, string>() };
    for (const product of this.products()) {
      for (const facet of ['vendor', 'tag', 'category', 'brand'] as const) {
        for (const value of catalogFacetValues(product, facet)) {
          options[facet].set(value, facet === 'category' ? this.productCategoryLabel(product) : value);
        }
      }
    }
    for (const collection of this.collections()) options.collection.set(collection.id, collection.title);
    return options;
  });
  readonly filterPanelOptions = computed(() => {
    const panel = this.filterPanel();
    const state = this.listState();
    const facet = this.activeFacet();
    if (facet) return Array.from(this.facetOptions()[facet], ([value, label]) => ({
      value, label, selected: state.facets?.[facet]?.includes(value) ?? false,
    })).sort((a, b) => a.label.localeCompare(b.label, 'es'));
    if (panel === 'status') {
      return this.statusViews.map(view => ({ value: view.id, label: view.label, selected: state.status === view.id }));
    }
    if (panel === 'kind') {
      return this.kindOptions
        .filter((option) => option.id !== 'all')
        .map((option) => ({
          value: option.id,
          label: `${option.label} (${this.kindCounts()[option.id]})`,
          selected: state.kind === option.id,
        }));
    }
    if (panel === 'inventory') {
      return catalogInventoryOptions.map(option => ({ ...option, selected: state.inventory === option.value }));
    }
    if (panel === 'publication') {
      const options: Array<{ value: string; label: string; selected: boolean }> = [];
      if (this.storeActive()) {
        options.push(
          { value: 'published', label: 'En tienda web', selected: state.publication === 'published' },
          { value: 'unpublished', label: 'Ocultos en tienda', selected: state.publication === 'unpublished' },
        );
      }
      options.push(
        { value: 'whatsapp', label: 'En WhatsApp', selected: state.publication === 'whatsapp' },
        { value: 'instagram', label: 'En Instagram', selected: state.publication === 'instagram' },
        { value: 'no-channels', label: 'Sin canales publicados', selected: state.publication === 'no-channels' },
      );
      return options;
    }
    return [];
  });
  readonly collections = signal<CollectionDto[]>([]);
  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.filteredProducts().length / this.listState().pageSize)));
  readonly currentPage = computed(() => Math.min(this.listState().page, this.totalPages()));
  readonly listStart = computed(() => this.filteredProducts().length ? (this.currentPage() - 1) * this.listState().pageSize + 1 : 0);
  readonly listEnd = computed(() => Math.min(this.currentPage() * this.listState().pageSize, this.filteredProducts().length));
  private readonly pageProducts = computed(() => this.filteredProducts().slice(Math.max(0, this.listStart() - 1), this.listEnd()));
  private readonly selectedProductIds = signal<ReadonlySet<string>>(new Set());
  readonly bulkSaving = signal(false);
  readonly bulkPublicationOpen = signal(false);
  readonly bulkPublicationRemoving = signal(false);
  readonly bulkOrganization = signal<{ field: 'tags' | 'collectionIds'; action: 'add' | 'remove' } | null>(null);
  readonly bulkOrganizationValue = signal('');
  readonly bulkPublicationChannels = signal<ReadonlySet<ProductChannelKind>>(new Set());
  readonly publicationChannels = computed(() =>
    PUBLICATION_CHANNELS.filter(channel => channel.id !== 'STORE' || this.storeActive()),
  );
  readonly selectedProducts = computed(() =>
    this.pageProducts().filter(product => this.selectedProductIds().has(product.id)),
  );
  readonly showOnlySelected = linkedSignal<boolean, boolean>({
    source: () => this.selectedProducts().length > 0,
    computation: () => false,
  });
  readonly visibleProducts = computed(() =>
    this.showOnlySelected() ? this.selectedProducts() : this.pageProducts(),
  );
  readonly selectedStatuses = computed(() => new Set(this.selectedProducts().map(product => this.productStatus(product))));
  readonly allVisibleSelected = computed(() =>
    this.visibleProducts().length > 0 && this.selectedProducts().length === this.visibleProducts().length,
  );
  readonly hasListFilters = computed(() => this.activeListFilters().length > 0 || Boolean(this.listState().query.trim()));
  readonly loading = signal(true);
  readonly loadFailed = signal(false);
  readonly saving = signal(false);
  readonly deleting = signal(false);
  readonly editorOpen = signal(false);
  readonly editingId = signal<string | null>(null);
  private readonly injector = inject(Injector);
  private readonly editorStoreUrl = signal<string | null>(null);
  readonly hasListStorePreview = computed(() => this.pageProducts().some(product => this.productStoreLink(product)));
  readonly catalogStockForList = catalogStock;
  readonly editedProduct = computed(() => this.products().find(product => product.id === this.editingId()));
  readonly adjacentProducts = computed(() => {
    const products = this.filteredProducts();
    const index = products.findIndex(product => product.id === this.editingId());
    if (products.length < 2 || index < 0) return null;
    return { previous: products[index - 1], next: products[index + 1] };
  });
  readonly editedProductUrl = computed(() => {
    const product = this.editedProduct();
    return product ? this.productStoreLink(product) : null;
  });
  readonly editingVersion = signal<string | null>(null);
  readonly handleLocked = signal(false);
  readonly variantsEnabled = signal(false);
  readonly media = signal<MediaDraft[]>([]);
  readonly mediaLibrarySelection = signal<ReadonlySet<string> | null>(null);
  readonly mediaLibrarySearch = signal('');
  private readonly availableLibraryPhotos = computed(() => {
    const attached = new Set(this.media().map(photo => photo.url));
    const photos = new Map<string, { url: string; alt: string; productName: string }>();
    for (const product of this.products()) {
      for (const photo of product.media ?? []) {
        if (attached.has(photo.url) || photos.has(photo.url)) continue;
        photos.set(photo.url, { url: photo.url, alt: photo.alt ?? '', productName: product.name });
      }
    }
    return photos;
  });
  readonly mediaLibrary = computed(() => {
    const query = normalizeCatalogSearch(this.mediaLibrarySearch().trim());
    return [...this.availableLibraryPhotos().values()]
      .filter(photo => normalizeCatalogSearch(`${photo.productName} ${photo.alt}`).includes(query));
  });
  /** Selected tile in the Shopify-style media grid (alt / caption / ambient). */
  readonly selectedMediaIndex = signal<number | null>(null);
  readonly mediaDraggingIndex = signal<number | null>(null);
  readonly mediaDropTargetIndex = signal<number | null>(null);
  readonly uploading = signal(false);
  readonly detailsEnabled = signal(false);
  readonly setEnabled = signal(false);
  readonly components = signal<ComponentInput[]>([]);
  readonly pieceOptions = computed(() =>
    this.products().filter(
      (product) =>
        product.id !== this.editingId() &&
        product.kind === 'PRODUCT' &&
        !(product.variants?.length ?? 0) &&
        !(product.components?.length ?? 0),
    ),
  );
  readonly categoryDraft = signal('');
  readonly kindDraft = signal('');
  readonly vendorDraft = signal('');
  readonly brandDraft = signal('');
  readonly lineDraft = signal('');
  readonly errorMessage = signal<string | null>(null);
  readonly exportWarning = signal<string | null>(null);
  readonly variantDrafts = signal<VariantDraft[]>([]);
  readonly axes = signal<VariantAxis[]>([]);
  readonly axesPending = signal(false);
  readonly variantError = signal<string | null>(null);
  readonly variantGroupBy = signal('');
  readonly variantSearchOpen = signal(false);
  readonly variantQuery = signal('');
  readonly variantOptionFilters = signal<Record<string, string>>({});
  readonly variantGroupsOpen = signal<ReadonlySet<string>>(new Set());
  readonly variantDetailsOpen = signal<ReadonlySet<string>>(new Set());
  readonly variantPhotoTarget = signal<{ indexes: number[]; label: string } | null>(null);
  readonly variantPage = signal(0);
  readonly variantGroupOptions = computed(() => [...new Set(this.variantDrafts().flatMap(v => v.options.map(o => o.name)))]);
  readonly activeVariantGroup = computed(() => {
    const options = this.variantGroupOptions();
    const selected = this.variantGroupBy();
    if (options.length < 2 || selected === '__all') return '';
    return options.includes(selected) ? selected : options[0];
  });
  readonly variantSearchResults = computed<VariantRow[]>(() => {
    const query = this.variantQuery().trim().toLocaleLowerCase('es');
    return this.variantDrafts().map((variant, index) => ({ variant, index, key: variant.id || keyOf(variant.options) }))
      .filter(row => (!query || `${this.variantLabel(row.variant)} ${row.variant.sku}`.toLocaleLowerCase('es').includes(query))
        && this.variantGroupOptions().every(name => {
          const selected = this.variantOptionFilters()[name];
          return !selected || row.variant.options.some(option => option.name === name && option.value === selected);
        }));
  });
  readonly variantRows = computed(() => this.matchingVariants().slice(this.variantPage() * 25, (this.variantPage() + 1) * 25));
  readonly selectedVariantKeys = signal<ReadonlySet<string>>(new Set());
  readonly selectedVariantRows = computed(() => this.variantSearchResults().filter(row => this.selectedVariantKeys().has(row.key)));
  readonly showSelectedVariantsOnly = signal(false);
  readonly matchingVariants = computed(() => {
    const selected = this.selectedVariantRows();
    return this.showSelectedVariantsOnly() && selected.length ? selected : this.variantSearchResults();
  });

  setShowSelectedVariantsOnly(checked: boolean): void {
    this.showSelectedVariantsOnly.set(checked);
    this.variantPage.set(0);
  }
  readonly variantGroups = computed(() => {
    const name = this.activeVariantGroup();
    const groupKey = (row: VariantRow) => name ? row.variant.options.find(o => o.name === name)?.value ?? 'Sin valor' : 'Todas las variantes';
    const groups = new Map<string, VariantRow[]>();
    for (const row of this.variantRows()) { const key = groupKey(row); groups.set(key, [...(groups.get(key) ?? []), row]); }
    return [...groups].map(([key, rows]) => {
      const allRows = this.matchingVariants().filter(row => groupKey(row) === key);
      const photos = new Set(allRows.map(row => row.variant.imageUrl));
      const prices = new Set(allRows.map(({variant}) => variant.priceInherited ? Number(this.productForm.controls.price.value) : variant.price));
      const stockKnown = allRows.every(({variant}) => variant.stockQty != null);
      return {
        key, rows, indexes: allRows.map(row => row.index), total: allRows.length,
        image: photos.size === 1 ? allRows[0].variant.imageUrl : null,
        price: prices.size === 1 ? [...prices][0] : null,
        stock: stockKnown ? allRows.reduce((sum, {variant}) => sum + (variant.stockQty ?? 0), 0) : null,
        available: allRows.filter(({variant}) => variant.isAvailable).length,
      };
    });
  });
  readonly categories = signal<CatalogCategory[]>([]);
  readonly categoryNames = computed(() => new Map(this.categories().map(category => [category.id, category.name])));

  productCategoryLabel(product: ProductDto): string {
    return this.categoryNames().get(product.categoryId ?? '') || product.categories[0] || '—';
  }
  /** Selected category with full inherited metafields (loaded via categoryById). */
  readonly categoryDetail = signal<CatalogCategory | null>(null);
  readonly classificationError = signal(false);
  readonly categoryId = signal('');
  readonly attributeValues = signal<Record<string, string[]>>({});
  /** Shopify: metafields pinned into the card (vs suggested “+ name” pills). */
  readonly activeMetafieldKeys = signal<string[]>([]);
  readonly categoryMetafieldsOpen = signal(true);
  readonly productMetafieldDialog = signal(false);
  readonly productMetafieldError = signal('');
  readonly variantMetafieldsOpen = signal(false);
  readonly seoOpen = signal(false);
  readonly productMetafields = signal<ProductMetafield[]>([]);
  readonly tags = signal<string[]>([]);
  readonly tagDraft = signal('');
  readonly pickingKey = signal<string | null>(null);
  readonly pickerQuery = signal('');
  readonly customEntryDraft = signal('');
  /** Shopify Admin category picker: drill-down parent id (null = roots). */
  private readonly attributeMenus = viewChildren<DsMenuComponent>('attributeMenu');
  readonly categoryBrowseId = signal<string | null>(null);
  readonly categorySearch = signal('');
  readonly kindCategories = computed(() => this.categories().filter((category) => category.kind === this.formValues().kind));
  readonly categorySuggestion = computed(() => {
    if (!this.editorOpen() || this.editingId() || this.categoryId()) return null;
    const values = this.formValues();
    const tokens = normalizeCatalogSearch(`${values.name} ${values.descriptionShort}`)
      .split(/[^a-z0-9]+/).filter(token => token.length >= 3);
    if (!tokens.length) return null;
    const matches = this.kindCategories().filter(category => !category.hasChildren).map(category => {
      const path = category.path.map(item => item.name).join(' ');
      const labelTokens = normalizeCatalogSearch(`${path} ${category.name}`).split(/[^a-z0-9]+/).filter(token => token.length >= 3);
      const matched = new Set(tokens.filter(token => labelTokens.includes(token)));
      const score = matched.size / Math.max(labelTokens.length, 1);
      return { category, score, matched: matched.size };
    }).filter(item => item.matched > 0 && item.score >= 0.3)
      .sort((a, b) => b.score - a.score || b.matched - a.matched || b.category.path.length - a.category.path.length);
    const best = matches[0];
    if (!best || best.score < 0.3) return null;
    return { category: best.category, path: best.category.path.map(item => item.name).join(' › ') };
  });
  readonly dismissedCategorySuggestion = signal<string | null>(null);
  readonly visibleCategorySuggestion = computed(() => {
    const suggestion = this.categorySuggestion();
    if (this.dismissedCategorySuggestion() && this.dismissedCategorySuggestion() !== suggestion?.category.id) {
      this.dismissedCategorySuggestion.set(null);
    }
    return suggestion && suggestion.category.id !== this.dismissedCategorySuggestion() ? suggestion : null;
  });
  readonly selectedCategory = computed(() => {
    const detail = this.categoryDetail();
    if (detail && detail.id === this.categoryId()) return detail;
    return this.categories().find((category) => category.id === this.categoryId());
  });
  readonly categoryBrowseParent = computed(() => {
    const id = this.categoryBrowseId();
    if (!id) return null;
    return this.kindCategories().find((category) => category.id === id) ?? null;
  });
  /** Shopify “Volver a {parent}” label while drilling the taxonomy. */
  readonly categoryBrowseBackLabel = computed(() => {
    const current = this.categoryBrowseParent();
    if (!current?.parentId) return 'Todas';
    return this.categories().find((category) => category.id === current.parentId)?.name ?? 'Categorías';
  });
  readonly categoryPickerItems = computed(() => {
    const kindRows = this.kindCategories();
    const query = normalizeCatalogSearch(this.categorySearch().trim());
    if (query) {
      return kindRows
        .filter((category) => normalizeCatalogSearch([...category.path.map(item => item.name), category.name].join(' ')).includes(query))
        .slice(0, 80);
    }
    const browseId = this.categoryBrowseId();
    const children = kindRows
      .filter((category) => category.parentId === browseId)
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
    if (!browseId) return children;
    const self = kindRows.find((category) => category.id === browseId);
    return self ? [self, ...children.filter((category) => category.id !== browseId)] : children;
  });
  /** Full taxonomy attributes for the selected category (Shopify shows Color here even when linked to variants). */
  readonly allCategoryAttributes = computed(() => this.selectedCategory()?.attributes ?? []);
  readonly connectedVariantAttributes = computed(() =>
    this.allCategoryAttributes().filter((attribute) => attribute.variant),
  );
  readonly activeMetafields = computed(() => {
    const pinned = new Set(this.activeMetafieldKeys());
    const values = this.attributeValues();
    return this.allCategoryAttributes().filter(
      (attribute) =>
        pinned.has(attribute.key) ||
        attribute.required ||
        (values[attribute.key]?.length ?? 0) > 0,
    );
  });
  readonly suggestedMetafields = computed(() => {
    const active = new Set(this.activeMetafields().map((attribute) => attribute.key));
    return this.allCategoryAttributes().filter((attribute) => !active.has(attribute.key));
  });
  readonly pickingAttribute = computed(() =>
    this.allCategoryAttributes().find((attribute) => attribute.key === this.pickingKey()) ?? null,
  );
  /** Selected entries shown checked at the top of the Shopify multi-picker. */
  readonly pickerSelectedOptions = computed(() => {
    const attribute = this.pickingAttribute();
    if (!attribute) return [] as string[];
    const selected = this.attributeValues()[attribute.key] ?? [];
    const query = this.pickerQuery().trim().toLocaleLowerCase('es');
    if (!query) return selected;
    return selected.filter((value) => value.toLocaleLowerCase('es').includes(query));
  });
  /** Taxonomy defaults still available to check (Shopify “Entradas predeterminadas”). */
  readonly pickerDefaultOptions = computed(() => {
    const attribute = this.pickingAttribute();
    if (!attribute?.values?.length) return [] as string[];
    const selected = new Set(this.attributeValues()[attribute.key] ?? []);
    const query = this.pickerQuery().trim().toLocaleLowerCase('es');
    return attribute.values.filter((value) => {
      if (selected.has(value)) return false;
      return !query || value.toLocaleLowerCase('es').includes(query);
    });
  });
  readonly pickerCanAddCustom = computed(() => {
    const attribute = this.pickingAttribute();
    if (!attribute) return false;
    const draft = (this.customEntryDraft().trim() || this.pickerQuery().trim());
    if (!draft) return false;
    const selected = this.attributeValues()[attribute.key] ?? [];
    if (selected.some((value) => value.toLocaleLowerCase('es') === draft.toLocaleLowerCase('es'))) {
      return false;
    }
    const defaults = attribute.values ?? [];
    if (defaults.some((value) => value.toLocaleLowerCase('es') === draft.toLocaleLowerCase('es'))) {
      return false;
    }
    return true;
  });
  readonly categoryPathIds = computed(() => new Set(this.selectedCategory()?.path.map((item) => item.id) ?? []));
  readonly isFragranceCategory = computed(
    () => this.categoryPathIds().has('fragrances') || this.categoryId() === 'fragrances',
  );
  readonly showHandle = signal(false);
  readonly faqs = signal<FaqDraft[]>([]);
  readonly maxFaqs = MAX_FAQS;

  readonly isEditing = computed(() => Boolean(this.editingId()));

  readonly shortDescriptionLimit = SHORT_DESCRIPTION_LIMIT;
  private savedShortDescription = '';

  readonly productForm = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(250)]],
    handle: ['', [Validators.required, Validators.minLength(2)]],
    descriptionShort: ['', [(control: AbstractControl<string>) => {
      if (control.value === this.savedShortDescription) return null;
      return Validators.maxLength(SHORT_DESCRIPTION_LIMIT)(control);
    }]],
    descriptionFull: ['', [Validators.maxLength(5000)]],
    categoriesText: [''],
    kind: ['PRODUCT' as ProductKind],
    digitalAccessUrl: ['', [Validators.maxLength(500), Validators.pattern(/^$|^https:\/\/[^\s]+$/)]],
    digitalInstructions: ['', [Validators.maxLength(600)]],
    digitalFormat: ['', [Validators.maxLength(80)]],
    license: ['', [Validators.maxLength(300)]],
    accessDuration: ['', [Validators.maxLength(200)]],
    returns: ['', [Validators.maxLength(300)]],
    useCasesText: [''],
    exclusionsText: [''],
    compatibilityText: [''],
    durationMinutes: [null as number | null, [Validators.min(5), Validators.max(1440)]],
    serviceMode: ['' as ServiceMode | ''],
    price: [0, [Validators.required, Validators.min(0)]],
    currency: ['PEN', Validators.required],
    status: ['DRAFT' as ProductStatus],
    channelStore: [false],
    channelWhatsapp: [false],
    channelInstagram: [false],
    stockUnlimited: [true],
    stockQty: [0, [Validators.min(0)]],
    compareAtPrice: [null as number | null, [Validators.min(0)]],
    cost: [null as number | null, [Validators.min(0)]],
    taxable: [true],
    brand: ['', [Validators.maxLength(60)]],
    vendor: ['', [Validators.maxLength(80)]],
    sku: ['', [Validators.maxLength(60)]],
    line: ['', [Validators.maxLength(80)]],
    shippingPackageId: [''],
    countryOfOrigin: [''],
    weightKg: [null as number | null, [Validators.min(0), Validators.max(2000)]],
    lengthCm: [null as number | null, [Validators.min(0), Validators.max(10000)]],
    widthCm: [null as number | null, [Validators.min(0), Validators.max(10000)]],
    heightCm: [null as number | null, [Validators.min(0), Validators.max(10000)]],
    seoTitle: ['', [Validators.maxLength(70)]],
    seoDescription: ['', [Validators.maxLength(160)]],
    size: ['', [Validators.maxLength(60)]],
    family: ['', [Validators.maxLength(80)]],
    intensity: ['', [Validators.maxLength(80)]],
    benefitsText: [''],
    usageText: [''],
    notesText: [''],
    highlightsText: [''],
    scentText: [''],
    montage: [false],
    audience: ['', [Validators.maxLength(200)]],
    attributesText: [''],
    contentsText: [''],
    warranty: ['', [Validators.maxLength(300)]],
    requirementsText: [''],
    coverage: ['', [Validators.maxLength(200)]],
    cancellation: ['', [Validators.maxLength(300)]],
    keywordsText: [''],
  });

  private readonly formValues = toSignal(
    this.productForm.valueChanges.pipe(
      startWith(this.productForm.getRawValue()),
      map(() => this.productForm.getRawValue()),
    ),
    { initialValue: this.productForm.getRawValue() },
  );

  readonly isService = computed(() => this.formValues().kind === 'SERVICE');
  readonly isDigital = computed(() => this.formValues().kind === 'DIGITAL');
  readonly isPhysical = computed(() => this.formValues().kind === 'PRODUCT');

  /** Minimum to save/publish — not the enrichment coach. */
  readonly readiness = computed(() => {
    const values = this.formValues();
    const hasName = values.name.trim().length >= 2;
    const hasDescription = values.descriptionShort.trim().length >= 8;
    const hasPrice = Number(values.price) > 0;
    const items = [
      {
        id: 'name',
        label: values.kind === 'SERVICE' ? 'Nombre del servicio' : 'Nombre del producto',
        done: hasName,
        required: true,
      },
      {
        id: 'description',
        label: 'Descripción corta',
        done: hasDescription,
        required: true,
      },
      {
        id: 'handle',
        label: 'Enlace del producto',
        done: slugify(values.handle).length >= 2,
        required: true,
      },
      { id: 'price', label: 'Precio', done: hasPrice, required: true },
    ];
    if (values.kind === 'DIGITAL') {
      items.push({
        id: 'access',
        label: 'Enlace de acceso seguro',
        done: /^https:\/\/[^\s]+$/.test(values.digitalAccessUrl.trim()),
        required: true,
      });
    }
    return items;
  });

  /** Warn when store visibility is on without a main photo. */
  readonly storePhotoWarning = computed(
    () =>
      this.formValues().channelStore &&
      !this.media().some((item) => item.kind === 'image'),
  );

  readonly completeness = computed(() => {
    const values = this.formValues();
    return productCompleteness({
      kind: values.kind,
      categories: this.parseCategories(values.categoriesText),
      photos: this.media().filter((item) => item.kind === 'image').length,
      descriptionFull: values.descriptionFull,
    });
  });

  readonly readinessReady = computed(() =>
    this.readiness()
      .filter((item) => item.required)
      .every((item) => item.done),
  );

  readonly pendingFields = computed(() => this.readiness().filter(item => !item.done).length);
  readonly editorPreview = computed(() => ({
    name: this.formValues().name.trim() || 'Nombre del producto',
    description: this.formValues().descriptionShort.trim(),
    price: this.formatPrice(Math.round(Number(this.formValues().price || 0) * 100), this.formValues().currency),
    image: this.media().find(item => item.kind === 'image')?.url,
  }));
  readonly editorStatus = computed(() => this.formValues().status);
  readonly editorPublicationDraft = signal<ReadonlySet<ProductChannelKind> | null>(null);
  readonly editorPublicationSummary = computed(() => {
    const values = this.formValues();
    if (values.status !== 'ACTIVE') return 'Sin publicar';

    const channels = this.publicationChannels().filter(channel => values[channel.field]);
    return channels.map(channel => channel.label).join(' · ') || 'Sin canales seleccionados';
  });
  readonly editorPublicationChanged = computed(() => {
    const draft = this.editorPublicationDraft();
    const values = this.formValues();
    return draft !== null && this.publicationChannels().some(channel => draft.has(channel.id) !== values[channel.field]);
  });

  readonly priceMargin = computed(() => {
    const { price, cost, currency } = this.formValues();
    if (price == null || cost == null || !Number.isFinite(price) || !Number.isFinite(cost) || price <= 0 || cost < 0) return null;
    const saleCents = toCents(price);
    if (saleCents <= 0) return null;
    const profitCents = saleCents - toCents(cost);
    return {
      profit: this.formatPrice(profitCents, currency),
      margin: new Intl.NumberFormat('es-PE', { style: 'percent', maximumFractionDigits: 1 }).format(profitCents / saleCents),
    };
  });

  readonly seoPreview = computed(() => {
    const values = this.formValues();
    const title = values.seoTitle.trim() || values.name.trim() || 'Título de la página';
    const description = values.seoDescription.trim() || values.descriptionShort.trim();
    const handle = slugify(values.handle);
    const storeUrl = this.storeActive() ? this.editorStoreUrl() : null;
    const url = handle ? (storeUrl?.replace(/\/$/, '') ?? '') + '/producto/' + encodeURIComponent(handle) : '';
    return { title: title.slice(0, 70), description: description.slice(0, 160), url };
  });
  readonly variantMetafieldCount = computed(() =>
    this.variantDrafts().reduce((sum, variant) => sum + (variant.metafields?.length ?? 0), 0),
  );
  readonly editorTitle = computed(() => {
    const name = this.formValues().name.trim();
    if (name) return name;
    return this.isEditing() ? 'Editar producto' : 'Agregar producto';
  });
  private readonly draftDirty = signal(false);
  private readonly formTick = toSignal(
    this.productForm.valueChanges.pipe(startWith(null)),
    { initialValue: null },
  );
  readonly editorPending = computed(() => {
    this.formTick();
    return this.productForm.dirty || this.draftDirty();
  });
  private touchEditor(): void {
    this.draftDirty.set(true);
  }

  focusEditorField(id: string): void {
    if (id === 'handle') this.showHandle.set(true);
    const names: Record<string, string> = {
      name: 'name',
      description: 'descriptionShort',
      handle: 'handle',
      price: 'price',
      access: 'digitalAccessUrl',
    };
    // Wait a tick so a newly revealed handle input exists in the DOM.
    setTimeout(() => {
      const field = this.host.nativeElement.querySelector<HTMLElement>(
        `[formControlName="${names[id] ?? id}"]`,
      );
      field?.focus({ preventScroll: true });
      field?.scrollIntoView?.({ block: 'center' });
    }, 0);
  }

  editorFieldError(id: string): string | null {
    const controls = this.productForm.controls;
    const field = id === 'description' ? controls.descriptionShort : id === 'access' ? controls.digitalAccessUrl : id === 'name' ? controls.name : id === 'handle' ? controls.handle : controls.price;
    if (!field.touched) return null;
    if (field.hasError('maxlength')) return 'Reduce el texto al máximo indicado.';
    if (this.readiness().find(item => item.id === id)?.done && !field.invalid) return null;
    const messages: Record<string, string> = {
      name: 'Escribe un nombre de al menos 2 caracteres.',
      description: 'Describe el producto con al menos 8 caracteres.',
      handle: 'Usa una dirección con al menos 2 letras o números.',
      price: 'Ingresa un precio mayor que cero.',
      access: 'Ingresa un enlace HTTPS válido para entregar el contenido.',
    };
    return messages[id] ?? null;
  }

  readonly nameCount = computed(() => this.formValues().name.length);
  readonly descriptionCount = computed(
    () => this.formValues().descriptionShort.length,
  );

  constructor() {
    afterNextRender(() => this.restoreSavedViews());
    effect(() => {
      if (this.storeActive() && this.products().some(product => this.channelIsPublished(product, 'STORE'))) {
        void this.loadEditorStoreUrl();
      }
    });
    this.productForm.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (this.errorMessage() === 'Revisa los datos marcados antes de guardar el producto.' && this.productForm.valid && this.readinessReady()) this.errorMessage.set(null);
    });
    this.productForm.controls.name.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((name) => {
        if (this.handleLocked() || this.editingId()) return;
        this.productForm.controls.handle.setValue(slugify(name), {
          emitEvent: false,
        });
      });

    this.productForm.controls.stockUnlimited.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((unlimited) => {
        const qty = this.productForm.controls.stockQty;
        if (unlimited) {
          qty.disable({ emitEvent: false });
        } else {
          qty.enable({ emitEvent: false });
        }
      });

    this.route.queryParamMap.pipe(
      map(params => params.get('nuevo')),
      distinctUntilChanged(),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(value => {
      const kind = value ? CREATE_KINDS.get(value) : undefined;
      if (kind && !this.editorOpen()) this.openCreate(kind);
    });
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      this.clearSelection();
      const migration = productFilterUrlMigration(params);
      if (Object.keys(migration).length) void this.router.navigate([], { relativeTo: this.route, queryParams: migration, queryParamsHandling: 'merge', replaceUrl: true });
    });
    void this.load();
    void this.loadCategories();
    void this.loadShippingPackages();
  }

  readonly shippingPackages = signal<ShippingPackage[]>([]);
  readonly shippingPackagesFailed = signal(false);
  readonly shippingPackageBusy = signal(false);
  readonly shippingPackageError = signal('');
  readonly shippingPackageDialog = signal<'create' | 'manage' | null>(null);
  readonly editingShippingPackage = signal<string | undefined>(undefined);
  private readonly selectShippingPackageOnSave = signal(true);
  readonly shippingDimensionsHelp = 'Mide el producto con su embalaje, tal como se enviará. Estas dimensiones se usan para calcular el costo del envío.';
  readonly dimensionFactors = { cm: 1, in: 2.54 } as const;
  readonly weightFactors = { kg: 1, g: 0.001, oz: 0.028349523125, lb: 0.45359237 } as const;
  readonly productDimensionUnit = signal<keyof ProductsPage['dimensionFactors']>('cm');
  readonly productWeightUnit = signal<keyof ProductsPage['weightFactors']>('kg');
  readonly packageDimensionUnit = signal<keyof ProductsPage['dimensionFactors']>('cm');
  readonly packageWeightUnit = signal<keyof ProductsPage['weightFactors']>('kg');
  readonly shippingPackageForm = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(80)]],
    length: [0, [Validators.required, Validators.min(0.1), Validators.max(10000)]],
    width: [0, [Validators.required, Validators.min(0.1), Validators.max(10000)]],
    height: [0, [Validators.required, Validators.min(0.1), Validators.max(10000)]],
    weight: [0, [Validators.required, Validators.min(0), Validators.max(1000)]],
    isDefault: [false],
  });
  readonly shippingCountries = (() => {
    const names = new Intl.DisplayNames(['es'], { type: 'region' });
    return 'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' ').map(code => ({ code, name: names.of(code) ?? code })).sort((a,b) => a.name.localeCompare(b.name, 'es'));
  })();
  readonly selectedShippingPackage = computed(() => this.shippingPackages().find(p => p.id === this.formValues().shippingPackageId));
  readonly defaultShippingPackage = computed(() => this.shippingPackages().find(p => p.isDefault));
  packageDescription(p: ShippingPackage): string { return [p.lengthMm / 10, p.widthMm / 10, p.heightMm / 10].map(n => n.toLocaleString('es-PE')).join(' × ') + ' cm, ' + (p.weightGrams / 1000).toLocaleString('es-PE') + ' kg'; }
  async loadShippingPackages(): Promise<void> {
    this.shippingPackagesFailed.set(false);
    try { this.shippingPackages.set(await this.api.shippingPackages()); } catch { this.shippingPackagesFailed.set(true); }
  }
  openShippingPackage(p?: ShippingPackage, selectOnSave = true): void {
    this.packageDimensionUnit.set('cm');
    this.packageWeightUnit.set('kg');
    this.selectShippingPackageOnSave.set(selectOnSave);
    this.editingShippingPackage.set(p?.id);
    this.shippingPackageError.set('');
    this.shippingPackageForm.reset({ name: p?.name ?? '', length: (p?.lengthMm ?? 0) / 10, width: (p?.widthMm ?? 0) / 10, height: (p?.heightMm ?? 0) / 10, weight: (p?.weightGrams ?? 0) / 1000, isDefault: p?.isDefault ?? false });
    this.shippingPackageDialog.set('create');
  }
  async saveShippingPackage(): Promise<void> {
    if (this.shippingPackageBusy()) return;
    this.shippingPackageForm.markAllAsTouched();
    if (this.shippingPackageForm.invalid || !this.shippingPackageForm.controls.name.value.trim()) return;
    this.shippingPackageBusy.set(true); this.shippingPackageError.set('');
    const v = this.shippingPackageForm.getRawValue();
    try {
      const p = await this.api.saveShippingPackage({ name: v.name.trim(), lengthMm: Math.round(v.length * 10), widthMm: Math.round(v.width * 10), heightMm: Math.round(v.height * 10), weightGrams: Math.round(v.weight * 1000), isDefault: v.isDefault }, this.editingShippingPackage());
      this.shippingPackages.update(items => [...items.filter(item => item.id !== p.id).map(item => p.isDefault ? { ...item, isDefault: false } : item), p]);
      await this.loadShippingPackages();
      if (this.selectShippingPackageOnSave()) {
        this.productForm.controls.shippingPackageId.setValue(p.id);
        this.productForm.markAsDirty();
        this.shippingPackageDialog.set(null);
      } else { this.shippingPackageDialog.set('manage'); }
    } catch { this.shippingPackageError.set('No pudimos guardar el embalaje. Inténtalo de nuevo.'); }
    finally { this.shippingPackageBusy.set(false); }
  }
  async deleteShippingPackage(p: ShippingPackage): Promise<void> {
    if (this.shippingPackageBusy() || !await this.confirmDialog.confirm({ title: 'Eliminar embalaje', message: 'Los productos que lo utilizan pasarán al embalaje predeterminado de la tienda.', confirmLabel: 'Eliminar' })) return;
    this.shippingPackageBusy.set(true);
    try { await this.api.removeShippingPackage(p.id); if (this.productForm.controls.shippingPackageId.value === p.id) { this.productForm.controls.shippingPackageId.setValue(''); this.productForm.markAsDirty(); } await this.loadShippingPackages(); }
    catch { this.shippingPackageError.set('No pudimos eliminar el embalaje.'); }
    finally { this.shippingPackageBusy.set(false); }
  }

  async load(): Promise<void> {
    this.clearSelection();
    this.loading.set(true);
    this.loadFailed.set(false);
    this.errorMessage.set(null);
    try {
      const [products, collections] = await Promise.all([
        this.api.list(),
        this.api.listCollections().catch(() => [] as CollectionDto[]),
      ]);
      this.products.set(products);
      this.collections.set(collections);
    } catch {
      this.loadFailed.set(true);
      this.errorMessage.set(
        'No pudimos cargar el catálogo. Revisa tu conexión e inténtalo de nuevo.',
      );
    } finally {
      this.loading.set(false);
    }
  }

  openCreate(kind: ProductKind = 'PRODUCT'): void {
    this.closeDescriptionSuggestion();
    this.editingId.set(null);
    this.editingVersion.set(null);
    this.contentPolicyOpen.set(false);
    this.contentPolicy.set(null);
    this.contentPolicyError.set('');
    this.editorHeaderScrolled.set(false);
    this.handleLocked.set(false);
    this.showHandle.set(false);
    this.variantsEnabled.set(false);
    this.media.set([]);
    this.selectedMediaIndex.set(null);
    this.mediaDraggingIndex.set(null);
    this.mediaDropTargetIndex.set(null);
    this.categoryDraft.set('');
    this.variantDrafts.set([]);
    this.axes.set([]);
    this.axesPending.set(false);
    this.resetVariantView();
    this.categoryId.set('');
    this.dismissedCategorySuggestion.set(null);
    this.categoryDetail.set(null);
    this.categoryBrowseId.set(null);
    this.categorySearch.set('');
    this.attributeValues.set({});
    this.activeMetafieldKeys.set([]);
    this.pickingKey.set(null);
    this.pickerQuery.set('');
    this.customEntryDraft.set('');
    this.categoryMetafieldsOpen.set(true);
    this.closeProductMetafieldDialog();
    this.variantMetafieldsOpen.set(false);
    this.seoOpen.set(false);
    if (this.storeActive() && !this.editorStoreUrl()) void this.loadEditorStoreUrl();
    this.productMetafields.set([]);
    this.tags.set([]);
    this.tagDraft.set('');
    this.variantPage.set(0);
    this.faqs.set([]);
    this.detailsEnabled.set(false);
    this.setEnabled.set(false);
    this.components.set([]);
    this.errorMessage.set(null);
    this.exportWarning.set(null);
    this.savedShortDescription = '';
    this.productForm.reset({
      audience: '',
      attributesText: '',
      contentsText: '',
      warranty: '',
      requirementsText: '',
      coverage: '',
      cancellation: '',
      keywordsText: '',
      name: '',
      handle: '',
      descriptionShort: '',
      descriptionFull: '',
      categoriesText: '',
      kind,
      digitalAccessUrl: '',
      digitalInstructions: '',
      digitalFormat: '',
      license: '',
      accessDuration: '',
      returns: '',
      useCasesText: '',
      exclusionsText: '',
      compatibilityText: '',
      durationMinutes: null,
      serviceMode: '',
      price: 0,
      currency: 'PEN',
      status: 'DRAFT',
      channelStore: false,
      channelWhatsapp: false,
      channelInstagram: false,
      stockUnlimited: true,
      stockQty: 0,
      compareAtPrice: null,
      cost: null,
      taxable: true,
      brand: '',
      vendor: '',
      sku: '',
      line: '',
      shippingPackageId: '',
      countryOfOrigin: '',
      weightKg: null,
      lengthCm: null,
      widthCm: null,
      heightCm: null,
      seoTitle: '',
      seoDescription: '',
      size: '',
      family: '',
      intensity: '',
      benefitsText: '',
      usageText: '',
      notesText: '',
      highlightsText: '',
      scentText: '',
      montage: false,
    });
    this.productForm.controls.stockQty.disable({ emitEvent: false });
    this.draftDirty.set(false);
    this.editorOpen.set(true);
  }

  openAdjacentProduct(product: ProductDto | undefined): void {
    if (product && this.canLeaveEditor()) this.openEdit(product);
  }

  openEdit(product: ProductDto): void {
    this.contentPolicyOpen.set(false);
    this.contentPolicy.set(null);
    this.closeDescriptionSuggestion();
    if (this.editingId() !== product.id) this.editorStoreUrl.set(null);
    if (this.storeActive()) {
      void this.loadEditorStoreUrl();
    }
    this.editingId.set(product.id);
    this.editingVersion.set(product.updatedAt);
    this.handleLocked.set(true);
    this.showHandle.set(false);
    this.errorMessage.set(null);
    this.exportWarning.set(null);
    this.variantsEnabled.set((product.variants?.length ?? 0) > 0);
    this.media.set(
      (product.media ?? []).map((item) => ({
        url: item.url,
        kind: item.kind === 'related' ? 'related' : 'image',
        alt: item.alt ?? '',
        caption: item.caption ?? '',
      })),
    );
    this.selectedMediaIndex.set(null);
    this.mediaDraggingIndex.set(null);
    this.mediaDropTargetIndex.set(null);
    this.categoryDraft.set('');
    const details = product.details ?? {};
    this.faqs.set((details.faqs ?? []).map((faq) => ({ ...faq })));
    this.setEnabled.set((product.components?.length ?? 0) > 0);
    this.components.set(
      (product.components ?? []).map((row) => ({ productId: row.componentId, quantity: row.quantity })),
    );
    this.savedShortDescription = product.descriptionShort ?? '';
    this.productForm.reset({
      sku: product.sku ?? '',
      line: product.line ?? '',
      size: details.size ?? '',
      family: details.family ?? '',
      intensity: details.intensity ?? '',
      benefitsText: (details.benefits ?? []).join('\n'),
      usageText: (details.usage ?? []).join('\n'),
      notesText: (details.notes ?? []).join('\n'),
      highlightsText: (details.highlights ?? []).join('\n'),
      scentText: (details.scent ?? [])
        .map((note) => (note.description ? `${note.name}: ${note.description}` : note.name))
        .join('\n'),
      montage: details.montage ?? false,
      audience: details.audience ?? '',
      attributesText: (details.attributes ?? [])
        .map((row) => `${row.name}: ${row.value}`)
        .join('\n'),
      contentsText: (details.contents ?? []).join('\n'),
      warranty: details.warranty ?? '',
      requirementsText: (details.requirements ?? []).join('\n'),
      coverage: details.coverage ?? '',
      cancellation: details.cancellation ?? '',
      keywordsText: (details.keywords ?? []).join(', '),
      name: product.name,
      handle: product.handle,
      descriptionShort: product.descriptionShort ?? '',
      descriptionFull: product.descriptionFull ?? '',
      categoriesText: (product.categories ?? []).join(', '),
      kind: product.kind,
      digitalAccessUrl: product.digitalAccessUrl ?? '',
      digitalInstructions: product.digitalInstructions ?? '',
      digitalFormat: details.digitalFormat ?? '',
      license: details.license ?? '',
      accessDuration: details.accessDuration ?? '',
      returns: details.returns ?? '',
      useCasesText: (details.useCases ?? []).join('\n'),
      exclusionsText: (details.exclusions ?? []).join('\n'),
      compatibilityText: (details.compatibility ?? []).join('\n'),
      durationMinutes: product.durationMinutes,
      serviceMode: product.serviceMode ?? '',
      price: product.basePriceCents / 100,
      currency: product.currency,
      status: product.status ?? (product.isAvailable ? 'ACTIVE' : 'DRAFT'),
      channelStore: product.channelListings?.some((row) => row.channel === 'STORE' && row.isPublished) ?? product.isPublishedOnStore,
      channelWhatsapp: product.channelListings?.some((row) => row.channel === 'WHATSAPP' && row.isPublished) ?? false,
      channelInstagram: product.channelListings?.some((row) => row.channel === 'INSTAGRAM' && row.isPublished) ?? false,
      stockUnlimited: product.stockUnlimited,
      stockQty: product.stockQty ?? 0,
      compareAtPrice:
        product.compareAtPriceCents === null ? null : product.compareAtPriceCents / 100,
      cost: product.costCents == null ? null : product.costCents / 100,
      taxable: product.taxable ?? true,
      brand: product.brand ?? '',
      vendor: product.vendor ?? '',
      shippingPackageId: product.shippingPackageId ?? '',
      countryOfOrigin: product.countryOfOrigin ?? '',
      weightKg: kgFromGrams(product.weightGrams),
      lengthCm: cmFromMm(product.lengthMm),
      widthCm: cmFromMm(product.widthMm),
      heightCm: cmFromMm(product.heightMm),
      seoTitle: product.seoTitle ?? '',
      seoDescription: product.seoDescription ?? '',
    });
    if (product.stockUnlimited) {
      this.productForm.controls.stockQty.disable({ emitEvent: false });
    } else {
      this.productForm.controls.stockQty.enable({ emitEvent: false });
    }
    this.tags.set([...(product.tags ?? [])]);
    this.tagDraft.set('');
    this.productMetafields.set(normalizeMetafieldDrafts(product.metafields));
    this.closeProductMetafieldDialog();
    this.variantMetafieldsOpen.set(false);
    this.seoOpen.set(false);
    const variants = product.variants ?? [];
    this.variantDrafts.set(variants.map((variant) => ({
      id: variant.id, sku: variant.sku ?? '', options: readOptions(variant),
      imageUrl: variant.imageUrl ?? null, price: variant.priceCents / 100,
      priceInherited: variant.priceInherited ?? false, isAvailable: variant.isAvailable, stockQty: variant.stockQty,
      expectedStockQty: variant.stockQty,
      metafields: normalizeMetafieldDrafts(variant.metafields),
    })));
    const optionValues = new Map<string, Set<string>>();
    for (const variant of this.variantDrafts()) for (const option of variant.options) {
      const values = optionValues.get(option.name) ?? new Set<string>();
      values.add(option.value); optionValues.set(option.name, values);
    }
    const orderedAxes: VariantAxis[] = [];
    const storedOptionNames = new Map([...optionValues.keys()].map(name => [name.trim().toLocaleLowerCase('es'), name]));
    for (const definition of product.optionDefinitions ?? []) {
      const name = storedOptionNames.get(definition.name.trim().toLocaleLowerCase('es')) ?? definition.name;
      const current = optionValues.get(name);
      if (!current) continue;
      const colors: Record<string, string> = {};
      const values: string[] = [];
      for (const entry of definition.values) {
        const row = typeof entry === 'string' ? { value: entry } : entry;
        const value = row.value.trim();
        if (row.color) colors[value] = row.color;
        if (current.delete(value)) values.push(value);
      }
      orderedAxes.push({ name, values: [...values, ...current].join('\n'), colors });
      optionValues.delete(name);
    }
    this.axes.set([...orderedAxes, ...[...optionValues].map(([name, values]) => ({ name, values: [...values].join('\n') }))]);
    if (orderedAxes.length) this.variantDrafts.update(drafts => orderVariantDrafts(this.axes(), drafts));
    this.axesPending.set(false);
    this.resetVariantView();
    this.categoryId.set(product.categoryId ?? '');
    this.categoryDetail.set(null);
    const attrs = normalizeAttributeValues(product.attributeValues);
    // Hydrate category attrs from legacy top-level details when the schema field is empty.
    if (details.family && !attrs['family']?.length) attrs['family'] = [details.family];
    if (details.intensity && !attrs['intensity']?.length) attrs['intensity'] = [details.intensity];
    if (details.audience && !attrs['audience']?.length) attrs['audience'] = [details.audience];
    // Legacy audience key → Shopify target-gender when present.
    if (attrs['audience']?.length && !attrs['target-gender']?.length) {
      attrs['target-gender'] = attrs['audience'];
      delete attrs['audience'];
    }
    this.attributeValues.set(attrs);
    this.syncActiveMetafieldKeys(attrs);
    this.pickingKey.set(null);
    this.pickerQuery.set('');
    this.customEntryDraft.set('');
    this.categoryMetafieldsOpen.set(true);
    if (product.categoryId) void this.hydrateCategoryDetail(product.categoryId, { resetValues: false });
    this.detailsEnabled.set(
      this.isFragranceCategory() ||
        Boolean(
          details.family ||
            details.intensity ||
            details.scent?.length ||
            details.notes?.length ||
            details.highlights?.length ||
            details.montage,
        ),
    );
    this.variantPage.set(0);
    this.draftDirty.set(false);
    this.productForm.markAsPristine();
    this.editorOpen.set(true);
    void this.loadContentPolicy(product.id);
  }

  async openContentPolicy(): Promise<void> {
    const id = this.editingId();
    if (!id) return;
    this.contentPolicyOpen.set(true);
    await this.loadContentPolicy(id);
  }

  private async loadContentPolicy(id: string): Promise<void> {
    const request = ++this.contentPolicyRequest;
    this.contentPolicyError.set('');
    this.contentPolicyLoading.set(true);
    try {
      const policy = await this.api.getContentPolicy(id);
      if (request === this.contentPolicyRequest && this.editingId() === id) this.contentPolicy.set(policy);
    } catch {
      if (request === this.contentPolicyRequest && this.editingId() === id) {
        this.contentPolicyError.set('No se pudo cargar el origen del contenido.');
      }
    } finally {
      if (request === this.contentPolicyRequest) this.contentPolicyLoading.set(false);
    }
  }

  closeContentPolicy(): void {
    if (!this.saving()) this.contentPolicyOpen.set(false);
  }

  async setContentFieldMode(field: CatalogContentField, mode: string): Promise<void> {
    if (mode !== 'inherit' && mode !== 'local' && mode !== 'source' && mode !== 'restoreLocal') return;
    const action: CatalogFieldAction = mode;
    const id = this.editingId();
    const productVersion = this.editingVersion();
    const policy = this.contentPolicy();
    if (!id || !productVersion || !policy || !this.auth.isManager() || this.productForm.dirty || this.editorPending() || this.saving()) return;
    if (action === 'source' && !await this.confirmDialog.confirm({
      title: 'Usar el valor de la tienda externa',
      message: `Se reemplazará el valor de «${this.contentFieldLabels[field]}» por la última versión sincronizada.`,
      confirmLabel: 'Usar valor externo',
    })) return;
    if (this.editingId() !== id || this.productForm.dirty || this.editorPending() || this.saving()) return;
    this.saving.set(true);
    this.contentPolicyError.set('');
    try {
      const next = await this.api.updateContentPolicy(id, { field, mode: action, productVersion, sourceVersion: policy.sourceVersion });
      if (action === 'source' || action === 'restoreLocal') {
        const product = await this.api.getById(id);
        this.products.update(items => items.map(item => item.id === id ? product : item));
        this.openEdit(product);
        this.contentPolicyOpen.set(true);
      }
      this.contentPolicy.set(next);
    } catch (error) {
      const message = error instanceof HttpErrorResponse && typeof error.error?.message === 'string'
        ? error.error.message
        : 'No se pudo actualizar el origen del contenido.';
      this.contentPolicyError.set(message);
    } finally {
      this.saving.set(false);
    }
  }

  private async loadEditorStoreUrl(): Promise<void> {
    try {
      const store = await this.injector.get(StoreApiService).get();
      this.editorStoreUrl.set(store.availability.public && store.storefront.status === 'PUBLISHED' ? store.url : null);
    } catch {
      this.editorStoreUrl.set(null);
    }
  }

  async copyEditedProductLink(): Promise<void> {
    const url = this.editedProductUrl();
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      this.notifications.success('Enlace del producto copiado');
    } catch {
      this.errorMessage.set('No se pudo copiar el enlace. Ábrelo desde Ver en tienda.');
    }
  }

  duplicateEditedProduct(): void {
    const product = this.editedProduct();
    if (!product || this.editorPending()) return;
    this.openEdit(product);
    this.editingId.set(null);
    this.editingVersion.set(null);
    this.handleLocked.set(false);
    const name = `${product.name.slice(0, 100)} (copia)`;
    const baseHandle = `${product.handle.slice(0, 60)}-copia`;
    let handle = baseHandle;
    for (let suffix = 2; this.products().some(item => item.handle === handle); suffix++) {
      handle = `${baseHandle}-${suffix}`;
    }
    this.productForm.patchValue({
      name, handle, sku: '', status: 'DRAFT', channelStore: false, channelWhatsapp: false, channelInstagram: false,
    });
    this.variantDrafts.update(variants => variants.map(variant => ({
      ...variant, id: undefined, expectedStockQty: undefined, sku: '',
    })));
    this.touchEditor();
  }

  async createAfterEditing(): Promise<void> {
    const productId = this.editingId();
    if (!productId || this.saving() || this.deleting() || this.uploading()) return;
    if (this.productForm.dirty || this.editorPending()) {
      const confirmed = await this.confirmDialog.confirm({
        title: '¿Descartar los cambios y agregar un producto?',
        message: 'Se perderán los cambios sin guardar del producto actual.',
        confirmLabel: 'Descartar y continuar',
        cancelLabel: 'Seguir editando',
        tone: 'danger',
      });
      if (!confirmed) return;
    }
    if (this.editingId() !== productId || this.saving() || this.deleting() || this.uploading()) return;
    this.openCreate();
    afterNextRender(() => {
      if (!this.editorOpen() || this.editingId()) return;
      const scroll = this.host.nativeElement.querySelector<HTMLElement>('.publish-frame__scroll');
      if (scroll) scroll.scrollTop = 0;
      scroll?.querySelector<HTMLInputElement>('input[formControlName="name"]')?.focus({ preventScroll: true });
    }, { injector: this.injector });
  }

  async archiveEditedProduct(): Promise<void> {
    const product = this.editedProduct();
    if (!product || this.editorPending() || this.saving() || this.deleting() || this.uploading()) return;
    this.saving.set(true);
    this.errorMessage.set(null);
    try {
      const confirmed = await this.confirmDialog.confirm({
        title: `¿Archivar «${product.name}»?`,
        message: 'El producto dejará de estar disponible en los canales de venta.',
        confirmLabel: 'Archivar producto',
      });
      if (!confirmed) return;
      const updated = await this.api.update(product.id, { status: 'ARCHIVED', expectedUpdatedAt: product.updatedAt });
      this.products.update(products => products.map(item => item.id === updated.id ? updated : item));
      this.openEdit(updated);
      this.notifications.success('Producto archivado');
    } catch (error) {
      this.errorMessage.set(this.mapSaveError(error));
    } finally {
      this.saving.set(false);
    }
  }

  readonly editorHeaderScrolled = signal(false);
  private saveAttention?: Animation;

  canLeaveEditor(): boolean {
    if (!this.editorOpen()) return true;
    const pending = this.productForm.dirty || this.editorPending();
    if (!pending && !this.saving() && !this.uploading() && !this.deleting()) return true;

    const host = this.host.nativeElement;
    const compact = host.ownerDocument.defaultView?.matchMedia?.('(width < 56.25rem)').matches;
    const capsule = host.querySelector<HTMLElement>(
      compact ? '.publish-frame__mobile-save' : '.publish-frame__save .ds-action-bar',
    );
    if (capsule) {
      const action = capsule.querySelector<HTMLButtonElement>('button[type="submit"]:enabled')
        ?? capsule.querySelector<HTMLButtonElement>('button:enabled');
      action?.focus({ preventScroll: true });
      const reducedMotion = capsule.ownerDocument.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.saveAttention?.cancel();
      if (!reducedMotion) {
        this.saveAttention = capsule.animate?.(
          [0, -6, 6, -4, 4, 0].map(offset => ({ translate: `${offset}px` })),
          { duration: 360, easing: 'ease-out' },
        );
      }
    }
    return false;
  }

  updateEditorHeader(heading: HTMLElement, event: Event): void {
    const scroll = event.currentTarget as HTMLElement;
    const header = scroll.querySelector('ds-page-header');
    if (header) {
      this.editorHeaderScrolled.set(heading.getBoundingClientRect().bottom <= header.getBoundingClientRect().bottom);
    }
  }

  closeEditor(): void {
    if (this.saving() || this.uploading()) return;
    this.closeDescriptionSuggestion();
    this.variantPhotoTarget.set(null);
    this.editorHeaderScrolled.set(false);
    this.editorOpen.set(false);
    this.editingId.set(null);
    this.variantDrafts.set([]);
    this.media.set([]);
    this.selectedMediaIndex.set(null);
    this.mediaDraggingIndex.set(null);
    this.mediaDropTargetIndex.set(null);
    this.draftDirty.set(false);
  }

  /** Restores the last loaded product (or a blank create draft) without leaving the editor. */
  discardEditorChanges(): void {
    if (this.saving() || this.uploading() || this.deleting()) return;
    const id = this.editingId();
    if (id) {
      const product = this.products().find((row) => row.id === id);
      if (product) {
        this.openEdit(product);
        return;
      }
    }
    this.openCreate();
  }

  toggleDetails(enabled: boolean): void {
    this.detailsEnabled.set(enabled);
  }

  /** A service has no stock of its own, so it cannot be sold as a set. */
  setKind(kind: ProductKind): void {
    this.productForm.controls.kind.setValue(kind);
    if (kind !== 'PRODUCT') this.setEnabled.set(false);
    this.setCategory('');
  }

  setInventoryTracking(tracked: boolean): void {
    const control = this.productForm.controls.stockUnlimited;
    control.markAsDirty();
    control.setValue(!tracked);
  }

  stepInventoryQuantity(delta: -1 | 1): void {
    const control = this.productForm.controls.stockQty;
    const quantity = Math.max(0, Math.trunc(Number(control.value) || 0) + delta);
    if (quantity === control.value) return;
    control.markAsDirty();
    control.setValue(quantity);
  }

  toggleSet(enabled: boolean): void {
    this.setEnabled.set(enabled);
    this.touchEditor();
    if (enabled) {
      this.variantsEnabled.set(false);
      if (!this.components().length) this.addComponent();
    }
  }

  addComponent(): void {
    const used = new Set(this.components().map((row) => row.productId));
    const next = this.pieceOptions().find((product) => !used.has(product.id));
    this.components.update((list) => [...list, { productId: next?.id ?? '', quantity: 1 }]);
    this.touchEditor();
  }

  updateComponent(index: number, patch: Partial<ComponentInput>): void {
    this.components.update((list) => list.map((row, i) => (i === index ? { ...row, ...patch } : row)));
    this.touchEditor();
  }

  removeComponent(index: number): void {
    this.components.update((list) => list.filter((_, i) => i !== index));
    this.touchEditor();
  }

  openMediaLibrary(): void {
    this.mediaLibrarySearch.set('');
    this.mediaLibrarySelection.set(new Set());
  }

  toggleLibraryPhoto(url: string, checked: boolean): void {
    const selection = new Set(this.mediaLibrarySelection());
    if (!checked) selection.delete(url);
    else if (selection.size < this.maxMedia - this.media().length) selection.add(url);
    this.mediaLibrarySelection.set(selection);
  }

  applyLibraryPhotos(): void {
    const selected = this.mediaLibrarySelection();
    if (!selected?.size) return;
    const photos = this.availableLibraryPhotos();
    const additions: MediaDraft[] = [];
    for (const url of selected) {
      const photo = photos.get(url);
      if (photo) additions.push({ url, kind: 'image', alt: photo.alt, caption: '' });
    }
    this.media.update(current => [...current, ...additions.slice(0, this.maxMedia - current.length)]);
    this.mediaLibrarySelection.set(null);
  }

  updateMedia(index: number, patch: Partial<MediaDraft>): void {
    this.media.update((list) => list.map((item, i) => (i === index ? { ...item, ...patch } : item)));
    this.touchEditor();
  }

  selectMedia(index: number): void {
    this.selectedMediaIndex.set(this.selectedMediaIndex() === index ? null : index);
  }

  setFeaturedMedia(index: number): void {
    if (index <= 0) return;
    this.media.update((list) => {
      if (index >= list.length) return list;
      const next = [...list];
      const [item] = next.splice(index, 1);
      next.unshift(item);
      return next;
    });
    this.selectedMediaIndex.set(0);
    this.touchEditor();
  }

  moveMedia(index: number, delta: -1 | 1): void {
    this.media.update((list) => {
      const target = index + delta;
      if (target < 0 || target >= list.length) return list;
      const next = [...list];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
    const selected = this.selectedMediaIndex();
    if (selected === index) this.selectedMediaIndex.set(index + delta);
    else if (selected === index + delta) this.selectedMediaIndex.set(index);
    this.touchEditor();
  }

  onMediaDragStart(index: number, event: DragEvent): void {
    this.mediaDraggingIndex.set(index);
    this.mediaDropTargetIndex.set(null);
    event.dataTransfer?.setData('text/plain', String(index));
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  }

  onMediaDragOver(event: DragEvent, targetIndex?: number): void {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    if (targetIndex !== undefined) {
      this.mediaDropTargetIndex.set(targetIndex === this.mediaDraggingIndex() ? null : targetIndex);
    }
  }

  onMediaDrop(targetIndex: number, event: DragEvent): void {
    event.preventDefault();
    const from = this.mediaDraggingIndex() ?? Number(event.dataTransfer?.getData('text/plain'));
    this.mediaDraggingIndex.set(null);
    this.mediaDropTargetIndex.set(null);
    if (!Number.isInteger(from) || from === targetIndex || from < 0 || from >= this.media().length) return;
    this.media.update((list) => {
      const next = [...list];
      const [item] = next.splice(from, 1);
      next.splice(targetIndex, 0, item);
      return next;
    });
    this.selectedMediaIndex.set(targetIndex);
    this.touchEditor();
  }

  onMediaDragEnd(): void {
    this.mediaDraggingIndex.set(null);
    this.mediaDropTargetIndex.set(null);
  }

  onMediaFileDragOver(event: DragEvent): void {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  }

  onMediaFilesDropped(event: DragEvent): void {
    event.preventDefault();
    void this.uploadProductImages(Array.from(event.dataTransfer?.files ?? []));
  }

  async onFiles(input: HTMLInputElement): Promise<void> {
    const files = Array.from(input.files ?? []);
    input.value = '';
    await this.uploadProductImages(files);
  }

  private async uploadProductImages(files: File[]): Promise<void> {
    if (!files.length || this.saving() || this.deleting() || this.uploading()) return;
    const room = MAX_MEDIA - this.media().length;
    if (room <= 0) {
      this.errorMessage.set(`Máximo ${MAX_MEDIA} fotos por producto.`);
      return;
    }
    this.uploading.set(true);
    this.errorMessage.set(null);
    try {
      for (const file of files.slice(0, room)) {
        const image = await resizeImage(file);
        const { url } = await this.api.uploadMedia(image.contentType, image.data);
        this.media.update((list) => [...list, { url, kind: 'image', alt: '', caption: '' }]);
        this.touchEditor();
      }
    } catch (error) {
      this.errorMessage.set(
        error instanceof HttpErrorResponse && error.status === 429
          ? 'Subiste muchas fotos seguidas. Espera un minuto e inténtalo de nuevo.'
          : 'No pudimos subir la foto. Usa una imagen JPG, PNG o WebP.',
      );
    } finally {
      this.uploading.set(false);
    }
  }

  pieceName(productId: string): string {
    return this.products().find((product) => product.id === productId)?.name ?? '';
  }

  pieceSelectable(id: string): boolean { return this.pieceOptions().some((piece) => piece.id === id); }
  hasMedia(url: string): boolean { return this.media().some((photo) => photo.url === url); }
  /** Shopify Admin: “Sandalias en Calzado” (leaf en parent). */
  categoryPath(category: CatalogCategory): string {
    const names = category.path.map((item) => item.name);
    if (names.length >= 2) return `${names[names.length - 1]} en ${names[names.length - 2]}`;
    return names[0] ?? category.name;
  }
  updateVariantStock(index: number, value: string): void { this.updateVariant(index, { stockQty: value.trim() ? Number(value) : null }); }

  stepVariantStock(index: number, delta: number): void {
    const variant = this.variantDrafts()[index];
    const stock = variant.stockQty ?? this.formValues().stockQty ?? 0;
    this.updateVariant(index, { stockQty: Math.max(0, Math.trunc(stock) + delta) });
  }

  onHandleInput(): void {
    this.handleLocked.set(true);
  }

  readonly descriptionSuggestionOpen = signal(false);
  readonly descriptionInstruction = signal('');
  private descriptionRequest = 0;
  readonly descriptionGenerating = signal(false);
  readonly descriptionSuggestion = signal('');
  readonly descriptionGenerationError = signal('');
  readonly detailedDescriptionLimit = 5000 - RICH_TEXT_PREFIX.length;
  setDescriptionContent(value: string): void {
    const control = this.productForm.controls.descriptionFull;
    control.setValue(value);
    control.markAsDirty();
  }

  async generateDescription(instruction: string, tone: string): Promise<void> {
    if (this.descriptionGenerating()) return;
    const { name, descriptionShort } = this.productForm.getRawValue();
    if (!name.trim() || !instruction.trim()) {
      this.descriptionGenerationError.set('Escribe el nombre del producto y los detalles que quieres destacar.');
      return;
    }
    const request = ++this.descriptionRequest;
    this.descriptionGenerating.set(true);
    this.descriptionSuggestion.set('');
    this.descriptionGenerationError.set('');
    try {
      const data = JSON.stringify({ product: name.trim(), descripción: descriptionShort.trim(), detalles: instruction.trim(), tono: tone });
      const prompt = 'Redacta solo la descripción detallada de este producto en español, en dos párrafos breves y texto plano. Usa únicamente los datos aportados. No inventes atributos, precios, inventario ni garantías. Datos: ' + data;
      const reply = await this.injector.get(ConsoleAssistantApiService).reply(prompt, [], 'products');
      if (!reply.text.trim() || reply.status === 'Ago no está disponible temporalmente') throw new Error('Draft unavailable');
      if (request === this.descriptionRequest && this.descriptionSuggestionOpen()) this.descriptionSuggestion.set(reply.text.trim().slice(0, this.detailedDescriptionLimit));
    } catch {
      if (request === this.descriptionRequest && this.descriptionSuggestionOpen()) this.descriptionGenerationError.set('No pudimos generar el texto. Inténtalo de nuevo.');
    } finally {
      if (request === this.descriptionRequest) this.descriptionGenerating.set(false);
    }
  }

  toggleDescriptionSuggestion(): void {
    if (this.descriptionSuggestionOpen()) this.closeDescriptionSuggestion(true);
    else this.openDescriptionSuggestion();
  }

  openDescriptionSuggestion(): void {
    this.descriptionSuggestion.set('');
    this.descriptionGenerationError.set('');
    this.descriptionSuggestionOpen.set(true);
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>('#product-description-instruction')?.focus(), { injector: this.injector });
  }

  closeDescriptionSuggestion(restoreFocus = false): void {
    this.descriptionRequest += 1;
    this.descriptionGenerating.set(false);
    this.descriptionInstruction.set('');
    this.descriptionSuggestionOpen.set(false);
    if (restoreFocus) this.host.nativeElement.querySelector<HTMLElement>('ds-rich-editor .rich-generate')?.focus();
  }

  useDescriptionSuggestion(): void {
    if (!this.descriptionSuggestion()) return;
    const control = this.productForm.controls.descriptionFull;
    control.markAsDirty();
    control.setValue(this.descriptionSuggestion());
    this.closeDescriptionSuggestion(true);
  }

  openHandleEditor(): void {
    this.showHandle.set(true);
  }

  toggleVariants(enabled: boolean): void {
    this.variantsEnabled.set(enabled);
    this.touchEditor();
    if (enabled && this.variantDrafts().length === 0) {
      this.addVariant();
    }
  }

  focusVariantOption(index: number): void {
    afterNextRender(() => {
      const input = this.host.nativeElement.querySelector<HTMLInputElement>(`#product-axis-${index}`);
      const editor = input?.closest('details');
      if (editor) editor.open = true;
      input?.focus();
    }, { injector: this.injector });
  }

  finishVariantOption(editor: HTMLDetailsElement, summary: HTMLElement): void {
    this.generateVariants();
    if (this.variantError()) return;
    editor.open = false;
    summary.focus();
  }

  async loadCategories(): Promise<void> {
    this.classificationError.set(false);
    try {
      this.categories.set(await this.api.categories());
      const selected = this.categoryId();
      if (selected) await this.hydrateCategoryDetail(selected, { resetValues: false });
    } catch {
      this.classificationError.set(true);
    }
  }

  openCategoryPicker(): void {
    const selected = this.selectedCategory();
    this.categoryBrowseId.set(selected?.parentId ?? null);
    this.categorySearch.set('');
  }

  categoryAncestorPath(category: CatalogCategory): string {
    return category.path.filter(item => item.id !== category.id).map(item => item.name).join(' › ');
  }

  browseCategoryChildren(category: CatalogCategory): void {
    this.categoryBrowseId.set(category.id);
    this.categorySearch.set('');
  }

  browseCategoryUp(): void {
    const current = this.categoryBrowseParent();
    this.categoryBrowseId.set(current?.parentId ?? null);
    this.categorySearch.set('');
  }

  async setCategory(id: string): Promise<void> {
    this.categoryId.set(id);
    this.dismissedCategorySuggestion.set(null);
    this.attributeValues.set({});
    this.pickingKey.set(null);
    this.pickerQuery.set('');
    this.customEntryDraft.set('');
    this.categoryMetafieldsOpen.set(true);
    this.touchEditor();
    if (!id) {
      this.categoryDetail.set(null);
      this.activeMetafieldKeys.set([]);
      return;
    }
    await this.hydrateCategoryDetail(id, { resetValues: true });
  }

  clearCategory(): void {
    void this.setCategory('');
  }

  dismissCategorySuggestion(): void {
    this.dismissedCategorySuggestion.set(this.visibleCategorySuggestion()?.category.id ?? null);
  }

  acceptCategorySuggestion(): void {
    const suggestion = this.visibleCategorySuggestion();
    if (suggestion) void this.setCategory(suggestion.category.id);
  }

  private async hydrateCategoryDetail(
    id: string,
    options: { resetValues: boolean },
  ): Promise<void> {
    try {
      const detail = await this.api.categoryById(id);
      this.categoryDetail.set(detail);
      this.detailsEnabled.set(
        detail.path.some((item) => item.id === 'hb-3-2-8') || detail.id === 'hb-3-2-8',
      );
      if (options.resetValues) {
        this.activeMetafieldKeys.set(
          detail.attributes.filter((attribute) => attribute.required).map((attribute) => attribute.key),
        );
      } else {
        this.syncActiveMetafieldKeys(this.attributeValues());
      }
      const suggested = detail.attributes.filter((attribute) => attribute.variant && attribute.required);
      if (!suggested.length) return;
      // Shopify: required variant metafields also seed option axes.
      if (!this.variantDrafts().length) {
        this.variantsEnabled.set(true);
        this.axes.set(suggested.slice(0, 5).map((attribute) => ({ name: attribute.name, values: '', colors: {} })));
        this.axesPending.set(true);
        this.setEnabled.set(false);
      } else {
        this.variantsEnabled.set(true);
        this.ensureVariantAxesForCategory(suggested.map((attribute) => attribute.name));
      }
    } catch {
      this.categoryDetail.set(null);
      this.classificationError.set(true);
    }
  }

  toggleCategoryMetafields(): void {
    this.categoryMetafieldsOpen.update((open) => !open);
    if (!this.categoryMetafieldsOpen()) this.closeAttributePicker();
  }

  toggleVariantMetafields(): void {
    this.variantMetafieldsOpen.update((open) => !open);
  }

  openEditorPublication(): void {
    if (this.editorStatus() !== 'ACTIVE') return;
    const values = this.formValues();
    this.editorPublicationDraft.set(new Set(this.publicationChannels().filter(channel => values[channel.field]).map(channel => channel.id)));
  }

  toggleEditorPublicationChannel(channel: ProductChannelKind, selected: boolean): void {
    const draft = this.editorPublicationDraft();
    if (!draft) return;
    const next = new Set(draft);
    if (selected) next.add(channel);
    else next.delete(channel);
    this.editorPublicationDraft.set(next);
  }

  toggleAllEditorPublicationChannels(selected: boolean): void {
    if (!this.editorPublicationDraft()) return;
    this.editorPublicationDraft.set(new Set(selected ? this.publicationChannels().map(channel => channel.id) : []));
  }

  applyEditorPublication(): void {
    const draft = this.editorPublicationDraft();
    if (!draft || !this.editorPublicationChanged() || this.editorStatus() !== 'ACTIVE') return;
    const changes: Partial<Record<(typeof PUBLICATION_CHANNELS)[number]['field'], boolean>> = {};
    for (const { id, field } of this.publicationChannels()) changes[field] = draft.has(id);
    this.productForm.markAsDirty();
    this.productForm.patchValue(changes);
    this.editorPublicationDraft.set(null);
  }

  toggleSeo(): void {
    this.seoOpen.update((open) => !open);
  }

  closeProductMetafieldDialog(): void {
    this.productMetafieldDialog.set(false);
    this.productMetafieldError.set('');
  }

  addProductMetafield(key: string, value: string): void {
    if (this.productMetafields().length >= 50) return;
    const [field] = normalizeMetafieldDrafts([{ key, value }]);
    if (!field) {
      this.productMetafieldError.set('Ingresa una clave con letras o números y un valor.');
      return;
    }
    this.productMetafields.update((list) => [...list, field]);
    this.touchEditor();
    this.closeProductMetafieldDialog();
  }

  updateProductMetafield(index: number, patch: Partial<ProductMetafield>): void {
    this.productMetafields.update((list) =>
      list.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    );
    this.touchEditor();
  }

  removeProductMetafield(index: number): void {
    this.productMetafields.update((list) => list.filter((_, i) => i !== index));
    this.touchEditor();
  }

  addVariantMetafield(variantIndex: number): void {
    this.variantDrafts.update((list) =>
      list.map((variant, i) => {
        if (i !== variantIndex) return variant;
        const metafields = [...(variant.metafields ?? [])];
        if (metafields.length >= 50) return variant;
        return { ...variant, metafields: [...metafields, { key: '', value: '' }] };
      }),
    );
    this.touchEditor();
  }

  updateVariantMetafield(
    variantIndex: number,
    fieldIndex: number,
    patch: Partial<ProductMetafield>,
  ): void {
    this.variantDrafts.update((list) =>
      list.map((variant, i) => {
        if (i !== variantIndex) return variant;
        const metafields = [...(variant.metafields ?? [])];
        metafields[fieldIndex] = { ...metafields[fieldIndex], ...patch };
        return { ...variant, metafields };
      }),
    );
    this.touchEditor();
  }

  removeVariantMetafield(variantIndex: number, fieldIndex: number): void {
    this.variantDrafts.update((list) =>
      list.map((variant, i) => {
        if (i !== variantIndex) return variant;
        return {
          ...variant,
          metafields: (variant.metafields ?? []).filter((_, fi) => fi !== fieldIndex),
        };
      }),
    );
    this.touchEditor();
  }

  activateMetafield(key: string): void {
    this.activeMetafieldKeys.update((keys) => (keys.includes(key) ? keys : [...keys, key]));
    this.touchEditor();
    afterNextRender(() => {
      this.attributeMenus().find(menu => menu.menuId() === 'product-attribute-' + key)?.show();
    }, { injector: this.injector });
  }

  clearMetafield(key: string): void {
    const attribute = this.allCategoryAttributes().find((item) => item.key === key);
    this.attributeValues.update((values) => {
      const next = { ...values };
      delete next[key];
      return next;
    });
    if (!attribute?.required) {
      this.activeMetafieldKeys.update((keys) => keys.filter((item) => item !== key));
    }
    if (this.pickingKey() === key) this.closeAttributePicker();
    this.touchEditor();
  }

  openAttributePicker(key: string): void {
    this.pickingKey.set(key);
    this.pickerQuery.set('');
    this.customEntryDraft.set('');
  }

  closeAttributePicker(): void {
    this.pickingKey.set(null);
    this.pickerQuery.set('');
    this.customEntryDraft.set('');
  }

  addAttributeValue(key: string, value: string): void {
    const trimmed = value.trim();
    if (!trimmed) return;
    this.attributeValues.update((values) => {
      const current = values[key] ?? [];
      if (current.includes(trimmed)) return values;
      return { ...values, [key]: [...current, trimmed] };
    });
    this.activeMetafieldKeys.update((keys) => (keys.includes(key) ? keys : [...keys, key]));
    this.touchEditor();
  }

  removeAttributeValue(key: string, value: string): void {
    this.attributeValues.update((values) => {
      const next = (values[key] ?? []).filter((item) => item !== value);
      if (!next.length) {
        const copy = { ...values };
        delete copy[key];
        return copy;
      }
      return { ...values, [key]: next };
    });
    this.touchEditor();
  }

  /** Shopify multi-picker: check toggles value without closing. */
  togglePickerEntry(value: string): void {
    const key = this.pickingKey();
    if (!key) return;
    const selected = this.attributeValues()[key] ?? [];
    if (selected.includes(value)) this.removeAttributeValue(key, value);
    else this.addAttributeValue(key, value);
  }

  addCustomPickerEntry(): void {
    const key = this.pickingKey();
    const draft = this.customEntryDraft().trim() || this.pickerQuery().trim();
    if (!key || !draft) return;
    this.addAttributeValue(key, draft);
    this.customEntryDraft.set('');
    this.pickerQuery.set('');
  }

  metafieldClearLabel(attribute: CatalogAttribute): string {
    const count = this.attributeValues()[attribute.key]?.length ?? 0;
    if (count === 0) return `Eliminar campo: ${attribute.name}`;
    if (count === 1) return `Borrar valor: ${attribute.name}`;
    return `Borrar valores: ${attribute.name}`;
  }

  attributeSwatch(attributeName: string, value: string): string | null {
    if (!/color/i.test(attributeName)) return null;
    return COLOR_SWATCHES[value.trim().toLocaleLowerCase('es')] ?? null;
  }

  private syncActiveMetafieldKeys(values: Record<string, string[]>): void {
    const attrs = this.selectedCategory()?.attributes ?? [];
    const keys = attrs
      .filter((attribute) => attribute.required || (values[attribute.key]?.length ?? 0) > 0)
      .map((attribute) => attribute.key);
    this.activeMetafieldKeys.set(keys);
  }

  /** Adds missing category option axes (e.g. Color, Talla) without wiping merchant values. */
  private ensureVariantAxesForCategory(names: string[]): void {
    const existing = new Set(this.axes().map((axis) => axis.name.trim().toLocaleLowerCase('es')));
    const missing = names.filter((name) => !existing.has(name.trim().toLocaleLowerCase('es')));
    if (!missing.length) return;
    this.axes.update((axes) => [
      ...axes,
      ...missing.slice(0, Math.max(0, 5 - axes.length)).map((name) => ({ name, values: '', colors: {} })),
    ]);
    this.axesPending.set(true);
  }

  isColorAxis(axis: VariantAxis): boolean {
    return isColorAxisName(axis.name);
  }

  axisColor(axis: VariantAxis, value: string): string {
    return axis.colors?.[value.trim()] ?? '#cccccc';
  }

  setAxisColor(axisIndex: number, value: string, color: string): void {
    const key = value.trim();
    if (!key || !/^#[0-9A-Fa-f]{6}$/.test(color)) return;
    this.axes.update((axes) =>
      axes.map((axis, index) =>
        index === axisIndex
          ? { ...axis, colors: { ...(axis.colors ?? {}), [key]: color.toLowerCase() } }
          : axis,
      ),
    );
    this.touchEditor();
  }

  addAxis(): void {
    if (this.axes().length < 5) {
      this.axes.update((axes) => [...axes, { name: '', values: '' }]);
      this.axesPending.set(true);
      this.touchEditor();
    }
  }

  updateAxis(index: number, patch: Partial<VariantAxis>): void {
    const previous = this.axes()[index];
    if (patch.name !== undefined && previous) {
      this.variantDrafts.update(list => list.map(variant => ({ ...variant, options: variant.options.map(option => option.name === previous.name.trim() ? { ...option, name: patch.name!.trim() } : option) })));
      if (this.variantGroupBy() === previous.name.trim()) this.variantGroupBy.set(patch.name.trim());
    }
    this.axes.update((axes) => axes.map((axis, i) => i === index ? { ...axis, ...patch } : axis));
    this.axesPending.set(true);
    this.variantError.set(null);
    this.touchEditor();
  }

  removeAxis(index: number): void {
    this.axes.update((axes) => axes.filter((_, i) => i !== index));
    this.touchEditor();
    if (!this.axes().length) {
      this.variantDrafts.set([]); this.variantsEnabled.set(false); this.axesPending.set(false); this.resetVariantView(); return;
    }
    this.axesPending.set(true);
    this.generateVariants();
  }

  generateVariants(): void {
    try {
      this.variantDrafts.set(generateCombinations(this.axes(), this.variantDrafts(), Number(this.productForm.controls.price.value), this.productForm.controls.sku.value.trim()));
      this.axesPending.set(false);
      this.variantPage.set(0); this.variantError.set(null);
    } catch (error) { this.variantError.set(error instanceof Error ? error.message : 'Revisa las opciones.'); }
  }

  axisValues(axis: VariantAxis): string[] { return axis.values.split(/[\n,]/); }
  variantAxisValues(name: string): string[] {
    return this.axisValues(this.axes().find(axis => axis.name === name) ?? { name, values: '' }).map(value => value.trim()).filter(Boolean);
  }

  variantValuePlaceholder(name: string): string {
    const normalized = name.trim().normalize('NFKC').toLocaleLowerCase('es');
    if (['color', 'colour', 'colores', 'colors'].includes(normalized)) {
      return 'Negro';
    }
    if (['talla', 'tamaño', 'size'].includes(normalized)) {
      return 'Mediana';
    }
    return 'Valor de opción';
  }

  moveVariantOption(move: { source: string; target: string }, axisIndex?: number): void {
    const axes = [...this.axes()];
    const source = Number(move.source);
    const target = Number(move.target);
    const axis = axisIndex === undefined ? undefined : axes[axisIndex];
    if (axis) {
      const values = this.axisValues(axis);
      if (values[source] === undefined || values[target] === undefined) return;
      values.splice(target, 0, ...values.splice(source, 1));
      axes[axisIndex!] = { ...axis, values: values.join('\n') };
    } else {
      if (!axes[source] || !axes[target]) return;
      axes.splice(target, 0, ...axes.splice(source, 1));
    }
    this.axes.set(axes);
    this.variantDrafts.update(drafts => orderVariantDrafts(axes, drafts));
    this.variantPage.set(0);
    this.touchEditor();
    const handleId = axisIndex === undefined ? `variant-axis-grip-${target}` : `variant-value-grip-${axisIndex}-${target}`;
    afterNextRender(() => {
      this.host.nativeElement.querySelector<HTMLButtonElement>(`#${handleId}`)?.focus({ preventScroll: true });
    }, { injector: this.injector });
  }

  updateAxisValue(axisIndex: number, valueIndex: number, value: string): void {
    const axis = this.axes()[axisIndex];
    const values = this.axisValues(axis);
    const previous = values[valueIndex].trim();
    if (previous) this.variantDrafts.update(list => list.map(variant => ({ ...variant, options: variant.options.map(option => option.name === axis.name.trim() && option.value === previous ? { ...option, value: value.trim() } : option) })));
    values[valueIndex] = value;
    const colors = { ...(axis.colors ?? {}) };
    if (previous && previous !== value.trim()) {
      if (colors[previous] && !colors[value.trim()]) colors[value.trim()] = colors[previous];
      delete colors[previous];
    }
    this.updateAxis(axisIndex, { values: values.join('\n'), colors });
  }

  addAxisValue(index: number, value: string): void {
    const axis = this.axes()[index];
    if (!value.trim() || this.axisValues(axis).length >= 50) return;
    this.updateAxis(index, { values: `${axis.values}\n${value.trim()}` });
    this.generateVariants();
  }

  removeAxisValue(axisIndex: number, valueIndex: number): void {
    const axis = this.axes()[axisIndex];
    const removed = this.axisValues(axis)[valueIndex]?.trim();
    const values = this.axisValues(axis).filter((_, index) => index !== valueIndex);
    const colors = { ...(axis.colors ?? {}) };
    if (removed) delete colors[removed];
    this.updateAxis(axisIndex, { values: values.join('\n'), colors });
    this.generateVariants();
  }

  variantLabel(variant: VariantDraft): string { return variant.options.map(o => o.value).join(' / '); }
  variantChildLabel(variant: VariantDraft): string { return variant.options.filter(o => o.name !== this.activeVariantGroup()).map(o => o.value).join(' / ') || this.variantLabel(variant); }

  setVariantGroup(value: string): void { this.variantGroupBy.set(value); this.variantPage.set(0); this.variantGroupsOpen.set(new Set()); }
  setVariantQuery(value: string): void { this.variantQuery.set(value); this.variantPage.set(0); }
  setVariantOptionFilter(name: string, value: string): void {
    this.variantOptionFilters.update(filters => ({ ...filters, [name]: value }));
    this.variantPage.set(0);
    this.variantGroupsOpen.set(new Set());
  }
  clearVariantSearch(): void {
    this.variantQuery.set('');
    this.variantOptionFilters.set({});
    this.variantSearchOpen.set(false);
    this.variantPage.set(0);
    this.variantGroupsOpen.set(new Set());
    afterNextRender(() => {
      this.host.nativeElement.querySelector<HTMLButtonElement>('#variant-search-trigger button')?.focus();
    }, { injector: this.injector });
  }
  toggleVariantSearch(): void {
    this.variantSearchOpen.update(open => !open);
    if (!this.variantSearchOpen()) {
      this.clearVariantSearch();
      return;
    }
    afterNextRender(() => {
      this.host.nativeElement.querySelector<HTMLInputElement>('#variant-search input')?.focus();
    }, { injector: this.injector });
  }
  toggleVariantGroup(key: string): void {
    this.variantGroupsOpen.update(current => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  allVariantGroupsOpen(): boolean {
    const open = this.variantGroupsOpen();
    return this.variantGroups().length > 0 && this.variantGroups().every(group => open.has(group.key));
  }

  toggleAllVariantGroups(): void {
    const keys = this.variantGroups().map(group => group.key);
    const collapse = this.allVariantGroupsOpen();
    this.variantGroupsOpen.update(current => {
      const next = new Set(current);
      for (const key of keys) {
        if (collapse) next.delete(key);
        else next.add(key);
      }
      return next;
    });
  }
  selectVariantPhoto(url: string | null): void {
    const target = this.variantPhotoTarget();
    if (!target) return;
    const indexes = new Set(target.indexes);
    this.variantDrafts.update(list => list.map((variant, index) => indexes.has(index) ? { ...variant, imageUrl: url } : variant));
    this.variantPhotoTarget.set(null);
  }

  toggleVariantDetails(key: string): void {
    this.variantDetailsOpen.update(current => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  private resetVariantView(): void {
    this.variantDetailsOpen.set(new Set());
    this.selectedVariantKeys.set(new Set());
    this.showSelectedVariantsOnly.set(false);
    this.variantSearchOpen.set(false); this.variantOptionFilters.set({});
    this.variantGroupBy.set(''); this.variantQuery.set(''); this.variantGroupsOpen.set(new Set());
    this.variantPhotoTarget.set(null); this.variantError.set(null);
  }

  selectVariantRows(rows: VariantRow[], checked: boolean): void {
    this.selectedVariantKeys.update(current => {
      const next = new Set(current);
      for (const row of rows) checked ? next.add(row.key) : next.delete(row.key);
      return next;
    });
    if (this.showSelectedVariantsOnly()) {
      this.variantPage.set(Math.min(this.variantPage(), this.variantPageCount() - 1));
      if (!this.selectedVariantRows().length) this.setShowSelectedVariantsOnly(false);
    }
  }

  selectedCountFor(rows: VariantRow[]): number {
    return rows.filter(row => this.selectedVariantKeys().has(row.key)).length;
  }

  clearVariantSelection(): void {
    this.selectedVariantKeys.set(new Set());
    this.setShowSelectedVariantsOnly(false);
  }

  applySelectedVariantPrice(input: HTMLInputElement): boolean {
    if (!input.value || !input.reportValidity()) return false;
    this.editSelectedVariants({ price: input.valueAsNumber, priceInherited: false });
    return true;
  }

  editSelectedVariantImages(remove = false): void {
    const rows = this.selectedVariantRows();
    if (remove) {
      this.editSelectedVariants({ imageUrl: null });
    } else {
      this.variantPhotoTarget.set({ indexes: rows.map(row => row.index), label: 'Variantes seleccionadas' });
    }
  }

  editSelectedVariants(patch: Partial<VariantDraft>): void {
    const indexes = new Set(this.selectedVariantRows().map(row => row.index));
    this.variantDrafts.update(rows => rows.map((row, index) => indexes.has(index) ? { ...row, ...patch } : row));
    this.touchEditor();
  }

  async removeSelectedVariants(): Promise<void> {
    const selection = this.selectedVariantRows();
    if (!await this.confirmDialog.confirm({
      title: 'Eliminar variantes seleccionadas',
      message: 'La eliminación se aplica al guardar el producto.',
      confirmLabel: 'Eliminar',
      tone: 'danger',
    })) return;
    this.selectVariantRows(selection, false);
    for (const row of [...selection].reverse()) this.removeVariant(row.index);
  }

  addVariant(): void {
    if (!this.axes().length) this.addAxis();
  }

  addFaq(): void {
    if (this.faqs().length >= MAX_FAQS) return;
    this.faqs.update((list) => [...list, { question: '', answer: '' }]);
  }

  updateFaq(index: number, patch: Partial<FaqDraft>): void {
    this.faqs.update((list) => list.map((faq, i) => (i === index ? { ...faq, ...patch } : faq)));
  }

  removeFaq(index: number): void {
    this.faqs.update((list) => list.filter((_, i) => i !== index));
  }

  setKindFilter(filter: KindFilter): void {
    this.setListFilter('kind', filter === 'all' ? '' : filter);
  }

  openFilterPanel(panel: Exclude<FilterPanelId, 'closed'> = 'dimensions'): void {
    this.filterSuggestionQuery.set('');
    this.filterPanel.set(panel);
  }

  closeFilterPanel(): void {
    this.filterPanel.set('closed');
  }

  onFilterQueryInput(value: string): void {
    this.setListFilter('q', value);
    this.filterSuggestionQuery.set(normalizeCatalogSearch(value.trim()));
    this.filterPanel.set('dimensions');
  }

  chooseFilter(value: string): void {
    if (this.filterPanel() === 'dimensions') {
      const dimension = this.visibleFilterDimensions().find(item => item.id === value);
      if (dimension) {
        if (this.filterSuggestionQuery()) this.setListFilter('q', '');
        this.openFilterPanel(dimension.id);
      }
    } else {
      this.applyFilterPanelValue(value);
    }
  }

  onFilterKeydown(event: KeyboardEvent, query: HTMLInputElement): void {
    if (event.defaultPrevented) return;
    if (event.key === 'Escape' && this.filterPanel() !== 'closed') {
      event.preventDefault();
      query.focus();
      this.closeFilterPanel();
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const target = event.target as HTMLElement;
    const options = Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>(FILTER_OPTION_SELECTOR));
    const index = options.findIndex(option => option === target);
    if (target !== query && index < 0) return;
    event.preventDefault();
    if (!this.showFilterPanel()) this.openFilterPanel();
    const offset = event.key === 'ArrowDown' ? 1 : -1;
    if (options.length) options[(index < 0 ? (offset === 1 ? 0 : options.length - 1) : (index + offset + options.length) % options.length)].focus();
    else afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>(FILTER_OPTION_SELECTOR)?.focus(), { injector: this.injector });
  }

  chooseFilterFromPanel(value: string, query: HTMLInputElement): void {
    const optionFocused = this.host.nativeElement.ownerDocument.activeElement?.matches(FILTER_OPTION_SELECTOR);
    const choosingDimension = this.filterPanel() === 'dimensions';
    this.chooseFilter(value);
    if (!optionFocused) return;
    if (this.filterPanel() === 'closed') {
      query.focus();
      this.closeFilterPanel();
    } else if (choosingDimension) {
      afterNextRender(() => {
        if (this.filterPanel() !== 'closed') {
          this.host.nativeElement.querySelector<HTMLElement>(FILTER_OPTION_SELECTOR)?.focus();
        }
      }, { injector: this.injector });
    }
  }

  applyFilterPanelValue(value: string): void {
    const panel = this.filterPanel();
    const facet = this.activeFacet();
    if (facet) {
      const selected = this.listState().facets?.[facet] ?? [];
      const next = selected.includes(value) ? selected.filter(item => item !== value) : [...selected, value];
      this.setListFilter(facet, next);
      return;
    }
    if (panel === 'status') this.setListFilter('status', value);
    if (panel === 'kind') this.setListFilter('kind', value);
    else if (panel === 'inventory') this.setListFilter('inventory', value);
    else if (panel === 'publication') this.setListFilter('publication', value);
    this.closeFilterPanel();
  }

  onFilterFocusOut(event: FocusEvent): void {
    if (this.filterPanel() === 'closed') return;
    const root = event.currentTarget as HTMLElement | null;
    const next = event.relatedTarget as Node | null;
    if (root && next && root.contains(next)) return;
    // Defer so option mousedown (preventDefault) can keep focus and apply the value.
    setTimeout(() => {
      const active = root?.ownerDocument.activeElement;
      if (root && active && root.contains(active)) return;
      this.closeFilterPanel();
    }, 0);
  }

  onFilterPointerDown(event: PointerEvent): void {
    if (this.filterPanel() !== 'closed' && !(event.target as Element | null)?.closest('.catalog-index-filters')) {
      this.closeFilterPanel();
    }
  }

  setListFilter(key: string, value: string | string[]): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { [key]: value === 'all' || !value.length ? null : value, page: null },
      queryParamsHandling: 'merge',
      replaceUrl: key === 'q',
    });
  }

  listColumnVisible(column: string): boolean {
    return !this.hiddenListColumns().has(column);
  }

  columnSort(column: string): 'ascending' | 'descending' | null {
    const pair = COLUMN_SORTS[column as keyof typeof COLUMN_SORTS];
    const sort = this.listState().sort;
    return pair?.[0] === sort ? 'ascending' : pair?.[1] === sort ? 'descending' : null;
  }

  canSortColumn(column: string): boolean {
    return Object.hasOwn(COLUMN_SORTS, column);
  }

  toggleColumnSort(column: string): void {
    const pair = COLUMN_SORTS[column as keyof typeof COLUMN_SORTS];
    if (pair) this.setListFilter('sort', this.columnSort(column) === 'ascending' ? pair[1] : pair[0]);
  }

  chooseSortCriterion(id: keyof typeof COLUMN_SORTS): void {
    if (this.sortCriterion().id === id) return;
    this.setListFilter('sort', COLUMN_SORTS[id][id === 'created' || id === 'updated' ? 1 : 0]);
  }

  chooseSortDirection(index: number): void {
    this.setListFilter('sort', COLUMN_SORTS[this.sortCriterion().id][index]);
  }

  private viewStorageKey(): string | null {
    const tenantId = this.auth.getTenantId?.();
    return tenantId ? `agopify.catalog.views.${tenantId}` : null;
  }

  private restoreSavedViews(): void {
    try {
      const key = this.viewStorageKey();
      if (key) {
        const views = this.readSavedViews(key);
        this.savedViews.set(views);
        const migrated = JSON.stringify(views);
        if (localStorage.getItem(key) !== migrated) {
          try { localStorage.setItem(key, migrated); } catch { /* The normalized views remain available in memory. */ }
        }
      }
    } catch {
      this.savedViews.set([]);
    }
  }

  private readSavedViews(key: string): SavedCatalogView[] {
    const views: SavedCatalogView[] = JSON.parse(localStorage.getItem(key) ?? '[]');
    return views.map(view => {
      const params = normalizeProductFilterParams(convertToParamMap(view.params));
      const entries = params.keys.map(name => {
        const values = params.getAll(name);
        return [name, values.length === 1 ? values[0] : values];
      });
      return { ...view, params: Object.fromEntries(entries) };
    });
  }

  applySavedView(view: SavedCatalogView): void {
    this.applyViewParams(view.params, view.id);
  }

  resetCatalogView(): void {
    const view = this.activeSavedView();
    this.applyViewParams(view?.params ?? {}, view?.id ?? null);
  }

  onSaveViewMenuKeydown(event: KeyboardEvent, menu: DsMenuComponent): void {
    if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 's') return;
    if (event.shiftKey) {
      event.preventDefault();
      event.stopPropagation();
      menu.close(false);
      this.namingView.set(true);
      return;
    }
    if (!this.activeSavedView()) return;
    event.preventDefault();
    event.stopPropagation();
    menu.close(false);
    this.saveCatalogView();
  }

  private applyViewParams(params: ViewParams, id: string | null): void {
    this.closeFilterPanel();
    void this.router.navigate([], { relativeTo: this.route,
      queryParams: { ...VIEW_DEFAULTS, ...params, view: id }, queryParamsHandling: 'merge' });
  }

  saveCatalogView(name?: string): void {
    const active = this.activeSavedView();
    const title = name?.trim() ?? active?.name;
    if (!title) return;
    const view = { id: name === undefined && active ? active.id : crypto.randomUUID(), name: title, params: this.viewSnapshot().params };
    const key = this.viewStorageKey();
    try {
      if (!key) throw new Error('Missing tenant');
      const stored = this.readSavedViews(key);
      const next = stored.some(item => item.id === view.id)
        ? stored.map(item => item.id === view.id ? view : item) : [...stored, view];
      localStorage.setItem(key, JSON.stringify(next));
      this.savedViews.set(next);
    } catch {
      this.notifications.show('error', 'No pudimos guardar la vista en este navegador.');
      return;
    }
    this.namingView.set(false);
    this.applySavedView(view);
    this.notifications.success('Vista guardada');
  }

  moveListColumn(move: { source: string; target: string }): void {
    const columns = moveCatalogColumn(this.orderedListColumns(), this.listColumns, move);
    if (columns === undefined) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { columns: columns },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  toggleListColumn(column: string): void {
    const visible = this.listColumns.filter(option => this.listColumnVisible(option.id) !== (option.id === column));
    const shown = visible.filter(option => DEFAULT_HIDDEN_COLUMNS.includes(option.id)).map(option => option.id);
    const hidden = this.listColumns.filter(option => !DEFAULT_HIDDEN_COLUMNS.includes(option.id) && !visible.includes(option));
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { hideColumns: hidden.map(option => option.id).join(',') || null, showColumns: shown.length ? shown : null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  setListPage(page: number): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: { page: page > 1 ? Math.min(page, this.totalPages()) : null }, queryParamsHandling: 'merge' });
  }

  clearListFilters(): void {
    this.closeFilterPanel();
    void this.router.navigate([], { relativeTo: this.route, queryParams: RESET_LIST_FILTERS, queryParamsHandling: 'merge' });
  }

  showCatalogAttention(key: 'status' | 'inventory' | 'publication', value: string): void {
    void this.router.navigate([], { relativeTo: this.route,
      queryParams: { ...RESET_LIST_FILTERS, [key]: value },
      queryParamsHandling: 'merge',
    });
  }

  readonly exportingPackage = signal(false);

  /** Spreadsheet of the current filtered list (not re-importable). */
  exportCatalogCsv(products: ProductDto[] = this.filteredProducts()): void {
    const url = URL.createObjectURL(
      new Blob([catalogCsv(products)], {
        type: 'text/csv;charset=utf-8',
      }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = 'catalogo-agopify.csv';
    link.click();
    URL.revokeObjectURL(url);
  }

  isProductSelected(id: string): boolean {
    return this.selectedProductIds().has(id);
  }

  selectProduct(id: string, checked: boolean): void {
    if (this.bulkSaving()) return;
    this.selectedProductIds.update(ids => {
      const next = new Set(ids);
      checked ? next.add(id) : next.delete(id);
      return next;
    });
  }

  selectVisibleProducts(checked: boolean): void {
    if (this.bulkSaving()) return;
    this.selectedProductIds.set(new Set(checked ? this.visibleProducts().map(product => product.id) : []));
  }

  clearSelection(): void {
    this.showOnlySelected.set(false);
    this.selectedProductIds.set(new Set());
  }

  openBulkPublication(remove = false): void {
    if (this.bulkSaving() || !this.selectedStatuses().has('ACTIVE')) return;
    this.bulkPublicationRemoving.set(remove);
    this.bulkPublicationChannels.set(new Set());
    this.bulkPublicationOpen.set(true);
  }

  toggleBulkPublicationChannel(channel: ProductChannelKind, checked: boolean): void {
    this.bulkPublicationChannels.update(channels => {
      const next = new Set(channels);
      checked ? next.add(channel) : next.delete(channel);
      return next;
    });
  }

  async publishSelectedProducts(): Promise<void> {
    if (!this.bulkPublicationOpen() || this.bulkSaving()) return;
    const requested = this.publicationChannels().filter(channel => this.bulkPublicationChannels().has(channel.id));
    if (!requested.length) return;

    const publish = !this.bulkPublicationRemoving();
    const targets = this.selectedProducts().filter(product =>
      this.productStatus(product) === 'ACTIVE' &&
      requested.some(channel => this.channelIsPublished(product, channel.id) !== publish),
    );
    this.bulkPublicationOpen.set(false);
    if (!targets.length) {
      this.notifications.success('Los canales elegidos ya tienen la visibilidad solicitada.');
      return;
    }

    this.bulkSaving.set(true);
    try {
      await this.updateSelectedProducts(targets, product => ({
        channelListings: PUBLICATION_CHANNELS.map(({ id }) => ({
          channel: id,
          isPublished: requested.some(item => item.id === id) ? publish : this.channelIsPublished(product, id),
        })),
      }));
    } finally {
      this.bulkSaving.set(false);
    }
  }

  openBulkOrganization(field: 'tags' | 'collectionIds', action: 'add' | 'remove'): void {
    if (this.bulkSaving() || !this.selectedProducts().length) return;
    this.bulkOrganizationValue.set('');
    this.bulkOrganization.set({ field, action });
  }

  async applyBulkOrganization(): Promise<void> {
    const operation = this.bulkOrganization();
    if (!operation || this.bulkSaving()) return;
    const { field, action } = operation;
    const isTag = field === 'tags';
    const value = this.bulkOrganizationValue().trim().replace(/\s+/g, ' ');
    if (!value || (isTag ? value.length > 40 : !this.collections().some(collection => collection.id === value))) return;

    const matches = (item: string) => isTag ? item.toLocaleLowerCase('es') === value.toLocaleLowerCase('es') : item === value;
    const targets = this.selectedProducts().filter(product =>
      (product[field] ?? []).some(matches) === (action === 'remove'),
    );
    this.bulkOrganization.set(null);
    if (action === 'add' && targets.some(product => (product[field]?.length ?? 0) >= (isTag ? 50 : 24))) {
      this.errorMessage.set(isTag
        ? 'Algún producto de la selección ya tiene el máximo de 50 etiquetas.'
        : 'Algún producto de la selección ya pertenece al máximo de 24 colecciones.');
      return;
    }
    if (!targets.length) {
      this.notifications.success('La selección ya tiene el cambio solicitado.');
      return;
    }

    this.bulkSaving.set(true);
    try {
      await this.updateSelectedProducts(targets, product => {
        const values = product[field] ?? [];
        return { [field]: action === 'add' ? [...values, value] : values.filter(item => !matches(item)) };
      });
    } finally {
      this.bulkSaving.set(false);
    }
  }

  async changeSelectedStatus(status: ProductStatus): Promise<void> {
    if (this.bulkSaving()) return;
    const targets = this.selectedProducts().filter(product => this.productStatus(product) !== status);
    if (!targets.length) return;

    this.bulkSaving.set(true);
    try {
      const action = { ACTIVE: 'Activar', ARCHIVED: 'Archivar', DRAFT: 'Pasar a borrador' }[status];
      const confirmed = await this.confirmDialog.confirm({
        title: `¿${action} ${targets.length === 1 ? '1 producto' : targets.length + ' productos'}?`,
        message: status === 'ACTIVE'
          ? 'Pasarán a estado activo. Puedes revisar en qué canales están publicados desde cada producto.'
          : 'Dejarán de estar disponibles en los canales de venta. Puedes cambiar su estado desde el catálogo.',
        confirmLabel: action,
      });
      if (!confirmed) return;

      await this.updateSelectedProducts(targets, () => ({ status }));
    } finally {
      this.bulkSaving.set(false);
    }
  }

  async deleteSelectedProducts(): Promise<void> {
    const targets = this.selectedProducts();
    if (this.bulkSaving() || !targets.length) return;
    this.bulkSaving.set(true);
    try {
      const confirmed = await this.confirmDialog.confirm({
        title: targets.length === 1 ? '¿Eliminar el producto seleccionado?' : `¿Eliminar ${targets.length} productos?`,
        message: 'Se quitarán del catálogo, la tienda web y el inventario. Los pedidos anteriores conservan su detalle.',
        confirmLabel: 'Eliminar',
        tone: 'danger',
      });
      if (!confirmed) return;

      const deleted = new Set<string>();
      this.errorMessage.set(null);
      for (const product of targets) {
        try {
          await this.api.remove(product.id);
          deleted.add(product.id);
        } catch {
          // Keep failed deletions selected for retry.
        }
      }
      this.products.update(products => products.filter(product => !deleted.has(product.id)));
      this.selectedProductIds.update(ids => new Set([...ids].filter(id => !deleted.has(id))));
      this.bookableProductId.update(id => id && deleted.has(id) ? null : id);
      if (deleted.size) {
        this.notifications.success(deleted.size === 1 ? '1 producto eliminado' : `${deleted.size} productos eliminados`);
      }
      const failed = targets.length - deleted.size;
      if (failed) this.errorMessage.set(failed === 1
        ? 'No se pudo eliminar 1 producto.'
        : `No se pudieron eliminar ${failed} productos.`);
    } finally {
      this.bulkSaving.set(false);
    }
  }

  private async updateSelectedProducts(
    targets: ProductDto[],
    payload: (product: ProductDto) => UpdateProductPayload,
  ): Promise<void> {
    this.errorMessage.set(null);
    const saved = new Map<string, ProductDto>();
    for (const product of targets) {
      try {
        const updated = await this.api.update(product.id, { ...payload(product), expectedUpdatedAt: product.updatedAt });
        saved.set(product.id, updated);
      } catch {
        // Keep unsuccessful rows selected so they can be checked or retried.
      }
    }
    this.products.update(products => products.map(product => saved.get(product.id) ?? product));
    this.selectedProductIds.update(ids => new Set(targets.map(product => product.id).filter(id => ids.has(id) && !saved.has(id))));
    const failed = targets.length - saved.size;
    if (saved.size) this.notifications.success(saved.size === 1 ? '1 producto actualizado' : `${saved.size} productos actualizados`);
    if (failed) this.errorMessage.set(failed === 1
      ? 'No se pudo actualizar 1 producto. Revisa su estado y vuelve a intentarlo.'
      : `No se pudieron actualizar ${failed} productos. Revisa su estado y vuelve a intentarlo.`);
  }

  /** Full package ZIP for «Importar catálogo» (backup before a DB reset). */
  async exportCatalogPackage(): Promise<void> {
    if (this.exportingPackage() || !this.products().length) return;
    this.exportingPackage.set(true);
    this.errorMessage.set(null);
    this.exportWarning.set(null);
    try {
      const pack = await this.api.exportPackage();
      const url = URL.createObjectURL(pack.blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = pack.filename;
      link.click();
      URL.revokeObjectURL(url);
      this.exportWarning.set(pack.warnings[0] ?? null);
      this.notifications.success('Paquete descargado');
    } catch {
      this.errorMessage.set(
        'No se pudo exportar el catálogo. Solo el dueño o un administrador puede hacerlo.',
      );
    } finally {
      this.exportingPackage.set(false);
    }
  }

  listScore(product: ProductDto): number {
    return productCompleteness({
      kind: product.kind,
      categories: product.categories ?? [],
      photos: (product.media ?? []).filter((item) => item.kind !== 'related').length,
      descriptionFull: product.descriptionFull,
    }).score;
  }

  removeVariant(index: number): void {
    this.variantDrafts.update((list) => list.filter((_, i) => i !== index));
    this.variantPage.set(Math.min(this.variantPage(), Math.max(0, Math.ceil(this.matchingVariants().length / 25) - 1)));
    this.touchEditor();
  }

  updateVariant(index: number, patch: Partial<VariantDraft>): void {
    this.variantDrafts.update((list) =>
      list.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    );
    this.touchEditor();
  }

  commitVariantPrice(indexes: number[], input: HTMLInputElement, previousPrice: number | null): void {
    const text = input.value.trim();
    const price = /^[0-9]+(?:[,.][0-9]{1,2})?$/.test(text) ? Number(text.replace(',', '.')) : NaN;
    if (Number.isFinite(price) && Number.isSafeInteger(Math.round(price * 100))) {
      if (price !== previousPrice) {
        const targets = new Set(indexes);
        this.variantDrafts.update(rows => rows.map((row, index) => targets.has(index) ? { ...row, price, priceInherited: false } : row));
        this.touchEditor();
      }
      input.value = price.toFixed(2).replace('.', ',');
    } else {
      input.value = previousPrice?.toFixed(2).replace('.', ',') ?? '';
    }
  }

  removeMediaUrl(index: number): void {
    const selected = this.selectedMediaIndex();
    if (selected === index) this.selectedMediaIndex.set(null);
    else if (selected !== null && selected > index) this.selectedMediaIndex.set(selected - 1);
    this.media.update((list) => list.filter((_, i) => i !== index));
    this.touchEditor();
  }

  classificationValue(field: 'kind' | 'vendor' | 'brand' | 'line'): string {
    return this.formValues()[field];
  }

  classificationOptions(field: 'kind' | 'vendor' | 'brand' | 'line', query: string): { value: string; label: string }[] {
    const search = normalizeCatalogSearch(query.trim());
    if (field === 'kind') {
      return [...CREATE_KINDS.values()]
        .map(value => ({ value, label: this.kindLabel(value) }))
        .filter(option => normalizeCatalogSearch(option.label).includes(search));
    }
    const values = new Map<string, string>();
    for (const candidate of [this.formValues()[field], ...this.products().map(product => product[field] ?? '')]) {
      const value = candidate.trim();
      const key = normalizeCatalogSearch(value);
      if (value && key.includes(search) && !values.has(key)) values.set(key, value);
    }
    const options = [...values.values()].sort((a, b) => a.localeCompare(b, 'es')).map(value => ({ value, label: value }));
    return search ? options : [{ value: '', label: field === 'vendor' ? 'Ninguno' : 'Ninguna' }, ...options];
  }

  hasClassificationOption(options: readonly { value: string }[], query: string): boolean {
    const search = normalizeCatalogSearch(query);
    return options.some(option => normalizeCatalogSearch(option.value) === search);
  }

  selectClassification(field: 'kind' | 'vendor' | 'brand' | 'line', value: string, picker: DsMenuComponent): void {
    if (field === 'kind') {
      const kind = [...CREATE_KINDS.values()].find(option => option === value);
      if (kind && kind !== this.productForm.controls.kind.value) {
        this.productForm.controls.kind.markAsDirty();
        this.setKind(kind);
      }
    } else {
      const control = this.productForm.controls[field];
      if (value.length <= (field === 'brand' ? 60 : 80) && value !== control.value) {
        control.markAsDirty();
        control.setValue(value);
      }
    }
    picker.close();
  }

  organizationMatches(kind: 'collection' | 'tag', query: string): string[] {
    const values = this.products().flatMap(product => kind === 'collection' ? product.categories : (product.tags ?? []));
    const selected = kind === 'collection' ? this.categoryChips() : this.tags();
    const search = normalizeCatalogSearch(query.trim());
    return [...new Set([...values, ...selected])]
      .filter(value => normalizeCatalogSearch(value).includes(search))
      .sort((a, b) => a.localeCompare(b, 'es'));
  }

  navigateOrganizationResults(event: KeyboardEvent, results: HTMLElement): void {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const options = Array.from(results.querySelectorAll<HTMLElement>('button:not(:disabled), input[type="checkbox"]:not(:disabled)'));
    if (!options.length) return;
    event.preventDefault();
    const index = options.indexOf(event.target as HTMLElement);
    const next = event.key === 'ArrowDown'
      ? (index + 1) % options.length
      : index <= 0 ? options.length - 1 : index - 1;
    options[next]?.focus();
  }

  submitOrganizationValue(kind: 'collection' | 'tag', canCreate: boolean, picker: { close(): void }): void {
    if (!canCreate) return;
    if (kind === 'collection') this.addCategoryFromDraft();
    else this.addTagFromDraft();
    picker.close();
  }

  toggleOrganizationValue(kind: 'collection' | 'tag', value: string): void {
    if (kind === 'collection') {
      if (this.categoryChips().includes(value)) this.removeCategory(value);
      else this.addCategoryFromDraft(value);
    } else {
      if (this.tags().includes(value)) this.removeTag(value);
      else this.addTagFromDraft(value);
    }
  }

  addCategoryFromDraft(draft = this.categoryDraft()): void {
    const value = draft.trim();
    if (!value) return;
    const current = this.parseCategories(
      this.productForm.controls.categoriesText.value,
    );
    if (current.length < 12 && !current.includes(value)) {
      this.productForm.controls.categoriesText.setValue(
        [...current, value].join(', '),
      );
    }
    if (draft === this.categoryDraft()) this.categoryDraft.set('');
  }

  removeCategory(category: string): void {
    const next = this.parseCategories(
      this.productForm.controls.categoriesText.value,
    ).filter((item) => item !== category);
    this.productForm.controls.categoriesText.setValue(next.join(', '));
  }

  categoryChips(): string[] {
    return this.parseCategories(this.formValues().categoriesText);
  }

  addTagFromDraft(draft = this.tagDraft()): void {
    const raw = draft.trim().replace(/\s+/g, ' ');
    if (!raw) return;
    const key = raw.toLocaleLowerCase('es');
    if (this.tags().some((tag) => tag.toLocaleLowerCase('es') === key)) {
      this.tagDraft.set('');
      return;
    }
    if (this.tags().length >= 50) return;
    this.tags.update((list) => [...list, raw.slice(0, 40)]);
    if (draft === this.tagDraft()) this.tagDraft.set('');
    this.touchEditor();
  }

  removeTag(tag: string): void {
    this.tags.update((list) => list.filter((item) => item !== tag));
    this.touchEditor();
  }

  private storeFields(values: {
    status: ProductStatus;
    channelStore: boolean;
    channelWhatsapp: boolean;
    channelInstagram: boolean;
    compareAtPrice: number | null;
    cost: number | null;
    taxable: boolean;
    brand: string;
    vendor: string;
    shippingPackageId: string;
    countryOfOrigin: string;
    weightKg: number | null;
    lengthCm: number | null;
    widthCm: number | null;
    heightCm: number | null;
    seoTitle: string;
    seoDescription: string;
    kind: ProductKind;
  }) {
    const compareAt =
      values.compareAtPrice === null || String(values.compareAtPrice) === ''
        ? null
        : toCents(Number(values.compareAtPrice));
    const cost =
      values.cost === null || String(values.cost) === ''
        ? null
        : toCents(Number(values.cost));
    const channelListings: Array<{ channel: ProductChannelKind; isPublished: boolean }> = [
      { channel: 'STORE', isPublished: values.channelStore },
      { channel: 'WHATSAPP', isPublished: values.channelWhatsapp },
      { channel: 'INSTAGRAM', isPublished: values.channelInstagram },
    ];
    const physical = values.kind === 'PRODUCT';
    return {
      status: values.status,
      channelListings,
      compareAtPriceCents: compareAt && compareAt > 0 ? compareAt : null,
      costCents: cost != null && cost >= 0 ? cost : null,
      taxable: values.taxable,
      brand: values.brand.trim() || null,
      vendor: values.vendor.trim() || null,
      tags: this.tags(),
      shippingPackageId: physical ? values.shippingPackageId || null : null,
      countryOfOrigin: physical ? values.countryOfOrigin || null : null,
      weightGrams: physical ? gramsFromKg(values.weightKg) : null,
      lengthMm: physical ? mmFromCm(values.lengthCm) : null,
      widthMm: physical ? mmFromCm(values.widthCm) : null,
      heightMm: physical ? mmFromCm(values.heightCm) : null,
      metafields: normalizeMetafieldDrafts(this.productMetafields()),
      seoTitle: values.seoTitle.trim() || null,
      seoDescription: values.seoDescription.trim() || null,
    };
  }

  private optionDefinitionsFromDrafts(): Array<{ name: string; values: Array<{ value: string; color?: string }> }> {
    if (!this.variantsEnabled() || this.setEnabled()) return [];
    return this.axes().map((axis) => ({
      name: axis.name.trim(),
      values: axis.values
        .split(/[\n,]/)
        .map((value) => value.trim())
        .filter(Boolean)
        .map((value) => {
          const color = axis.colors?.[value];
          return color ? { value, color } : { value };
        }),
    }));
  }

  async saveProduct(): Promise<void> {
    if (this.saving() || this.deleting() || this.uploading()) return;
    if (this.variantsEnabled() && !this.setEnabled() && this.axesPending()) {
      this.errorMessage.set('Completa las opciones de variantes antes de guardar.');
      return;
    }
    if (this.productForm.invalid || !this.readinessReady()) {
      this.productForm.markAllAsTouched();
      this.errorMessage.set(
        'Revisa los datos marcados antes de guardar el producto.',
      );
      const missing = this.readiness().find(item => !item.done);
      const invalid = Object.entries(this.productForm.controls).find(([, control]) => control.invalid);
      this.focusEditorField(missing?.id ?? invalid?.[0] ?? 'name');
      return;
    }

    const values = this.productForm.getRawValue();
    const handle = slugify(values.handle);
    if (handle.length < 2) {
      this.productForm.controls.handle.setErrors({ minlength: true });
      return;
    }

    const service = values.kind === 'SERVICE';
    const stockless = values.kind !== 'PRODUCT';
    const asSet = this.setEnabled() && !stockless;
    const components = asSet ? this.components() : [];
    if (components.some((row) => !row.productId || !Number.isInteger(row.quantity) || row.quantity < 1 || row.quantity > 20) || new Set(components.map((row) => row.productId)).size !== components.length) {
      this.errorMessage.set('Elige todas las piezas y cantidades válidas, sin repetir productos.'); return;
    }
    if (asSet && !components.length) {
      this.errorMessage.set('Agrega al menos una pieza al set o desactiva "Se vende como set".');
      return;
    }
    const duration = Number(values.durationMinutes);
    const extras = {
      kind: values.kind,
      categoryId: this.categoryId() || null,
      attributeValues: this.categoryId() ? this.attributeValues() : null,
      digitalAccessUrl: values.kind === 'DIGITAL' ? values.digitalAccessUrl.trim() || null : null,
      digitalInstructions: values.kind === 'DIGITAL' ? values.digitalInstructions.trim() || null : null,
      durationMinutes: service && duration > 0 ? Math.round(duration) : null,
      serviceMode: service && values.serviceMode ? values.serviceMode : null,
      sku: values.sku.trim() || null,
      line: values.line.trim() || null,
      details: this.detailsPayload(values),
      media: this.media().map(
        (item): MediaInput => ({
          url: item.url,
          kind: item.kind,
          alt: item.alt.trim() || undefined,
          caption: item.caption.trim() || undefined,
        }),
      ),
      components,
    };

    const variants = this.variantsEnabled() && !asSet ? this.variantDrafts().map((item) => ({
      ...(item.id ? { id: item.id } : {}), sku: item.sku.trim() || undefined,
      expectedStockQty: item.expectedStockQty,
      options: item.options, imageUrl: item.imageUrl, priceInherited: item.priceInherited,
      priceCents: toCents(item.priceInherited ? Number(values.price) : item.price),
      isAvailable: item.isAvailable, stockQty: stockless ? null : item.stockQty,
      metafields: normalizeMetafieldDrafts(item.metafields),
    })) : [];
    if (this.variantsEnabled() && !asSet && (!variants.length || new Set(variants.map((item) => keyOf(item.options))).size !== variants.length)) {
      this.errorMessage.set('Genera combinaciones válidas y distintas antes de guardar.'); return;
    }
    if (this.categoryId() && !this.selectedCategory()) {
      this.errorMessage.set('Carga la clasificación antes de guardar este producto.'); return;
    }
    const missing = this.selectedCategory()?.attributes.find((attribute) => {
      if (!attribute.required || (this.attributeValues()[attribute.key]?.length ?? 0) > 0) return false;
      if (!attribute.variant) return true;
      // Variant-defining attrs may be covered by option axes (Shopify connect).
      if (!variants.length) return true;
      return !variants.every((variant) =>
        variant.options.some(
          (option) =>
            option.name.trim().toLocaleLowerCase('es') === attribute.name.trim().toLocaleLowerCase('es') &&
            option.value.trim(),
        ),
      );
    });
    if (missing) {
      this.errorMessage.set(
        missing.variant
          ? `Completa «${missing.name}» en Metacampos de categoría o en Variantes.`
          : `Completa ${missing.name}.`,
      );
      return;
    }

    this.saving.set(true);
    this.errorMessage.set(null);
    try {
      const editingId = this.editingId();
      const saved = await (editingId
        ? this.api.update(editingId, {
            expectedUpdatedAt: this.editingVersion() ?? undefined,
            name: values.name.trim(),
            handle,
            descriptionShort: values.descriptionShort.trim() || undefined,
            descriptionFull: values.descriptionFull.trim() || '',
            categories: this.parseCategories(values.categoriesText),
            basePriceCents: toCents(values.price),
            currency: values.currency,
            stockUnlimited: stockless || values.stockUnlimited,
            stockQty: stockless || values.stockUnlimited ? null : Number(values.stockQty),
            variants,
            optionDefinitions: this.optionDefinitionsFromDrafts(),
            ...extras,
            ...this.storeFields(values),
          })
        : this.api.create({
            name: values.name.trim(),
            handle,
            descriptionShort: values.descriptionShort.trim() || undefined,
            descriptionFull: values.descriptionFull.trim() || undefined,
            categories: this.parseCategories(values.categoriesText),
            basePriceCents: toCents(values.price),
            currency: values.currency,
            stockUnlimited: stockless || values.stockUnlimited,
            stockQty: stockless || values.stockUnlimited
              ? undefined
              : Number(values.stockQty),
            variants,
            optionDefinitions: this.optionDefinitionsFromDrafts(),
            ...extras,
            ...this.storeFields(values),
          }));
      this.bookableProductId.set(
        saved?.kind === 'SERVICE' && saved.status === 'ACTIVE' && (saved.durationMinutes ?? 0) > 0 &&
        !saved.variants?.length && saved.channelListings?.some(listing => listing.channel === 'WHATSAPP' && listing.isPublished)
        && this.auth.isManager() ? saved.id : null,
      );
      if (editingId) {
        this.products.update(products => products.map(product => product.id === editingId ? saved : product));
        this.openEdit(saved);
        this.notifications.success('Producto actualizado');
      } else {
        this.editorOpen.set(false);
        this.editingId.set(null);
        this.draftDirty.set(false);
        this.notifications.success('Producto agregado al catálogo');
        await this.load();
      }
    } catch (error) {
      this.errorMessage.set(this.mapSaveError(error));
    } finally {
      this.saving.set(false);
    }
  }

  async deleteProduct(): Promise<void> {
    const productId = this.editingId();
    if (!productId) return;
    const name = this.productForm.controls.name.value.trim() || 'este producto';
    const confirmed = await this.confirmDialog.confirm({
      title: `¿Eliminar "${name}"?`,
      message:
        'Sale del catálogo, la tienda web y el inventario. Los pedidos anteriores conservan su detalle.',
      confirmLabel: 'Eliminar producto',
      tone: 'danger',
    });
    if (!confirmed) return;
    this.deleting.set(true);
    this.errorMessage.set(null);
    try {
      await this.api.remove(productId);
      if (this.bookableProductId() === productId) this.bookableProductId.set(null);
      this.products.set(this.products().filter((product) => product.id !== productId));
      this.closeEditor();
      this.notifications.success('Producto eliminado');
    } catch (error) {
      this.errorMessage.set(
        error instanceof HttpErrorResponse && error.status === 409 && typeof error.error?.message === 'string'
          ? error.error.message
          : 'No se pudo eliminar el producto. Inténtalo de nuevo.',
      );
    } finally {
      this.deleting.set(false);
    }
  }

  formatPrice(cents: number, currency: string): string {
    return new Intl.NumberFormat('es-PE', {
      style: 'currency',
      currency,
    }).format(cents / 100);
  }

  stockLabel(product: ProductDto): string {
    if (product.kind === 'DIGITAL') return 'Digital';
    if (product.kind === 'SERVICE') {
      return product.durationMinutes ? `Servicio · ${product.durationMinutes} min` : 'Servicio';
    }
    const pieces = product.components?.length ?? 0;
    if (pieces) return `Set · ${pieces} ${pieces === 1 ? 'pieza' : 'piezas'}`;
    const stock = catalogStock(product);
    if (stock === null) return 'Sin seguimiento';
    if (stock === 0) return 'Agotado';
    const variants = product.variants?.length ?? 0;
    const base = stock === 1 ? '1 en inventario' : `${stock} en inventario`;
    return variants ? `${base} · ${variants} var.` : base;
  }

  productStatus(product: ProductDto): ProductStatus {
    return product.status ?? (product.isAvailable ? 'ACTIVE' : 'DRAFT');
  }

  statusLabel(product: ProductDto): string {
    const status = this.productStatus(product);
    if (status === 'ACTIVE') return 'Activo';
    if (status === 'ARCHIVED') return 'Archivado';
    return 'Borrador';
  }

  kindLabel(kind: ProductKind): string {
    if (kind === 'SERVICE') return 'Servicio';
    if (kind === 'DIGITAL') return 'Producto digital';
    return 'Producto físico';
  }

  channelFlags(product: ProductDto): { whatsapp: boolean; instagram: boolean; store: boolean } {
    if (this.productStatus(product) !== 'ACTIVE') {
      return { whatsapp: false, instagram: false, store: false };
    }
    return {
      whatsapp: this.channelIsPublished(product, 'WHATSAPP'),
      instagram: this.channelIsPublished(product, 'INSTAGRAM'),
      store: this.storeActive() && this.channelIsPublished(product, 'STORE'),
    };
  }

  private channelIsPublished(product: ProductDto, channel: ProductChannelKind): boolean {
    return product.channelListings?.some(row => row.channel === channel && row.isPublished)
      ?? (channel === 'STORE' && product.isPublishedOnStore);
  }

  publishedListChannels(product: ProductDto) {
    const flags = this.channelFlags(product);
    return PUBLICATION_CHANNELS.filter(channel => flags[channel.id === 'WHATSAPP' ? 'whatsapp' : channel.id === 'INSTAGRAM' ? 'instagram' : 'store']);
  }

  productStoreLink(product: ProductDto): string | null {
    const url = this.editorStoreUrl();
    return url && this.channelFlags(product).store
      ? `${url.replace(/\/$/, '')}/producto/${encodeURIComponent(product.handle)}`
      : null;
  }

  setStatusView(status: 'all' | 'active' | 'draft' | 'archived'): void {
    void this.router.navigate([], { relativeTo: this.route,
      queryParams: { status: status === 'all' ? null : status, view: null, page: null }, queryParamsHandling: 'merge' });
  }

  availabilityLabel(product: ProductDto): string {
    if (this.productStatus(product) !== 'ACTIVE') return 'No disponible';
    return catalogStock(product) === 0 ? 'Sin stock' : 'Disponible';
  }

  thumb(product: ProductDto): string | null {
    return product.media?.find((item) => item.kind !== 'related')?.url ?? null;
  }

  private detailsPayload(values: ReturnType<ProductsPage['productForm']['getRawValue']>): ProductDetails | null {
    const details: ProductDetails = {};
    const text = (value: string) => value.trim() || undefined;
    const service = values.kind === 'SERVICE';
    const fragrance = this.isFragranceCategory() && values.kind === 'PRODUCT';
    const attrs = this.attributeValues();
    const firstAttr = (key: string) => attrs[key]?.[0]?.trim() || undefined;
    details.size = text(values.size);
    details.audience = text(values.audience) ?? firstAttr('audience');
    details.returns = text(values.returns);
    if (values.kind === 'DIGITAL') {
      details.digitalFormat = text(values.digitalFormat) ?? firstAttr('format');
      details.license = text(values.license) ?? firstAttr('license');
      details.accessDuration = text(values.accessDuration);
    }
    if (!service) details.warranty = text(values.warranty);
    if (service) {
      details.coverage = text(values.coverage);
      details.cancellation = text(values.cancellation);
    }
    if (fragrance) {
      // Store templates read top-level family/intensity; keep them in sync with category attrs.
      details.family = firstAttr('family') ?? text(values.family);
      details.intensity = firstAttr('intensity') ?? text(values.intensity);
    }
    const keepNotes = fragrance || Boolean(values.notesText.trim());
    const keepHighlights = fragrance || Boolean(values.highlightsText.trim());
    const listFields: Array<[keyof ProductDetails, string, boolean]> = [
      ['benefits', values.benefitsText, true],
      ['useCases', values.useCasesText, true],
      ['exclusions', values.exclusionsText, true],
      ['compatibility', values.compatibilityText, !service],
      ['contents', values.contentsText, true],
      ['usage', values.usageText, !service],
      ['requirements', values.requirementsText, service || values.kind === 'DIGITAL' || Boolean(values.requirementsText.trim())],
      ['notes', values.notesText, keepNotes],
      ['highlights', values.highlightsText, keepHighlights],
    ];
    for (const [key, raw, enabled] of listFields) {
      const list = enabled ? lines(raw) : [];
      if (list.length) (details as Record<string, unknown>)[key] = list;
    }
    const pairs = (raw: string, max: number) =>
      lines(raw)
        .slice(0, max)
        .map((row) => {
          const [name, ...rest] = row.split(':');
          return { name: name.trim(), rest: rest.join(':').trim() };
        })
        .filter((row) => row.name);
    const attributes = pairs(values.attributesText, 20)
      .filter((row) => row.rest)
      .map((row) => ({ name: row.name.slice(0, 60), value: row.rest.slice(0, 200) }));
    for (const definition of this.selectedCategory()?.attributes ?? []) {
      const list = this.attributeValues()[definition.key];
      if (list?.length) attributes.push({ name: definition.name, value: list.join(', ') });
    }
    if (attributes.length) details.attributes = [...new Map(attributes.map((attribute) => [attribute.name.trim().toLocaleLowerCase('es'), attribute])).values()];
    const keywords = values.keywordsText
      .split(',')
      .map((word) => word.trim().slice(0, 40))
      .filter(Boolean)
      .slice(0, 20);
    if (keywords.length) details.keywords = keywords;
    const faqs = this.faqs()
      .map((faq) => ({ question: faq.question.trim(), answer: faq.answer.trim() }))
      .filter((faq) => faq.question.length >= 3 && faq.answer);
    if (faqs.length) details.faqs = faqs;
    const keepScent = fragrance || Boolean(values.scentText.trim());
    const scent = keepScent
      ? pairs(values.scentText, 6).map((row) => ({
          name: row.name.slice(0, 80),
          ...(row.rest ? { description: row.rest.slice(0, 200) } : {}),
        }))
      : [];
    if (scent.length) details.scent = scent;
    if ((fragrance || values.montage) && values.montage) details.montage = true;
    const clean = Object.fromEntries(
      Object.entries(details).filter(([, value]) => value !== undefined),
    ) as ProductDetails;
    return Object.keys(clean).length ? clean : null;
  }

  private parseCategories(raw: string): string[] {
    return raw
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, 12);
  }

  private mapSaveError(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      const message =
        typeof error.error?.message === 'string'
          ? error.error.message
          : Array.isArray(error.error?.message)
            ? error.error.message.join(' ')
            : '';
      if (
        error.status === 409 ||
        /unique|already exists|handle/i.test(message)
      ) {
        return 'Ese identificador (handle) ya existe. Elige otro.';
      }
      if (error.status === 400) {
        return typeof error.error?.message === 'string'
          ? error.error.message
          : 'Revisa los campos: nombre, descripción y precio son obligatorios.';
      }
    }
    return 'No se pudo guardar el producto. Inténtalo de nuevo.';
  }
}
