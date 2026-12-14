import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { catchError, debounceTime, distinctUntilChanged, firstValueFrom, map, of, startWith, Subject, switchMap } from 'rxjs';
import {
  DsButtonComponent, DsCatalogFilterSearchComponent, DsCatalogIndexComponent, DsCatalogIndexControlsComponent,
  DsCatalogIndexSelectorComponent, DsCatalogIndexToolbarComponent, DsCheckboxComponent, DsEmptyStateComponent, DsIconComponent,
  DsMenuComponent, DsModalDirective, DsPageHeaderComponent,
} from '@agopify/ui';
import { CustomersApiService, type CustomerSummary, type CustomersPageResult } from '../../core/api/customers-api.service';
import { downloadCsv } from '../../shared/csv-download';
import { CatalogColumnControlsComponent } from '../../shared/catalog-column-controls.component';
import { moveCatalogColumn, orderCatalogColumns } from '../../shared/catalog-column-order';
import { customerChannelLabels, formatCustomerMoney } from './customer-display';

const segments = [
  { value: 'all', label: 'Todos los clientes' },
  { value: 'no_purchase', label: 'Sin compra pagada' },
  { value: 'pending_payment', label: 'Con pago pendiente' },
  { value: 'first_purchase', label: 'Primera compra' },
  { value: 'returning', label: 'Compradores recurrentes' },
  { value: 'duplicates', label: 'Posibles duplicados' },
  { value: 'inactive', label: '90 días sin comprar' },
] as const;
const columns = [
  { id: 'channels', label: 'Canales' },
  { id: 'activity', label: 'Última actividad' },
  { id: 'orders', label: 'Pedidos' },
  { id: 'total', label: 'Total pagado' },
] as const;
const sortCriteria = [
  { id: 'name', label: 'Cliente' },
  { id: 'activity', label: 'Última actividad' },
  { id: 'orders', label: 'Pedidos' },
] as const;

@Component({
  selector: 'app-customers',
  imports: [
    DatePipe, NgTemplateOutlet, RouterLink, DsButtonComponent, DsCatalogFilterSearchComponent, DsCatalogIndexComponent,
    DsCatalogIndexControlsComponent, DsCatalogIndexSelectorComponent, DsCatalogIndexToolbarComponent, DsCheckboxComponent, DsEmptyStateComponent, DsIconComponent,
    DsMenuComponent, DsModalDirective, DsPageHeaderComponent, ReactiveFormsModule, CatalogColumnControlsComponent,
  ],
  templateUrl: './customers.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomersPage {
  private readonly api = inject(CustomersApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly forms = inject(FormBuilder).nonNullable;
  private readonly refresh = new Subject<void>();
  private readonly searchChanges = new Subject<string>();

  protected readonly segments = segments;
  protected readonly query = signal('');
  protected readonly segment = signal<(typeof segments)[number]>(segments[0]);
  protected readonly channel = signal('');
  protected readonly sort = signal('activity');
  protected readonly direction = signal<'asc' | 'desc'>('desc');
  private readonly columnOrder = signal<string | null>(null);
  private readonly hiddenColumns = signal<string[]>([]);
  protected readonly sortCriteria = sortCriteria;
  protected readonly sortLabel = computed(() => sortCriteria.find(criterion => criterion.id === this.sort())?.label);
  protected readonly columnControls = computed(() => orderCatalogColumns(columns, this.columnOrder())
    .map(column => ({ ...column, shown: !this.hiddenColumns().includes(column.id) })));
  protected readonly visibleColumns = computed(() => this.columnControls().filter(column => column.shown));
  protected readonly viewChanged = computed(() =>
    this.sort() !== 'activity' || this.direction() !== 'desc' || !!this.columnOrder() || this.hiddenColumns().length > 0);
  protected readonly filtersOpen = signal(false);
  protected readonly result = signal<CustomersPageResult | null>(null);
  protected readonly loading = signal(true);
  protected readonly failed = signal(false);
  protected readonly createOpen = signal(false);
  protected readonly creating = signal(false);
  protected readonly createError = signal(false);
  protected readonly createForm = this.forms.group({
    name: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(120)]],
    phone: ['', [Validators.pattern(/^\+?[\d ().-]*\d[\d ().-]*$/), Validators.maxLength(30)]],
    email: ['', [Validators.email, Validators.maxLength(254)]],
  });
  protected readonly selection = signal<ReadonlyMap<string, CustomerSummary>>(new Map());
  protected readonly showOnlySelected = signal(false);
  protected readonly rows = computed(() => this.showOnlySelected()
    ? [...this.selection().values()]
    : this.result()?.items ?? []);
  protected readonly visibleSelectedCount = computed(() => this.rows().filter(row => this.selection().has(row.key)).length);
  protected readonly segmentOptions = computed(() => segments.map(item => ({ ...item, selected: item.value === this.segment().value })));
  protected readonly options = computed(() => [
    ...this.segmentOptions().map(item => ({ ...item, value: 'segment:' + item.value })),
    ...Object.entries(customerChannelLabels).map(([value, label]) => ({
      value: 'channel:' + value, label, selected: this.channel() === value,
    })),
  ]);
  protected readonly chips = computed(() => [
    ...(this.segment().value === 'all' ? [] : [{ key: 'segment', label: this.segment().label }]),
    ...(this.channel() ? [{ key: 'channel', label: customerChannelLabels[this.channel()] }] : []),
  ]);
  protected readonly lastPage = computed(() => {
    const result = this.result();
    return result ? Math.max(1, Math.ceil(result.total / result.pageSize)) : 1;
  });
  protected readonly channelLabels = customerChannelLabels;
  protected readonly formatMoney = formatCustomerMoney;

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe(params => {
      const order = orderCatalogColumns(columns, params.get('columns'));
      this.columnOrder.set(order.every((column, index) => column.id === columns[index].id) ? null : order.map(column => column.id).join(','));
      const hidden = new Set((params.get('hideColumns') ?? '').split(','));
      this.hiddenColumns.set(columns.filter(column => hidden.has(column.id)).map(column => column.id));
    });

    this.route.queryParamMap.pipe(
      map(params => ({
        query: (params.get('q') ?? '').slice(0, 120),
        segment: segments.find(item => item.value === params.get('segment')) ?? segments[0],
        channel: Object.keys(customerChannelLabels).find(channel => channel === params.get('channel')) ?? '',
        sort: ['name', 'orders', 'activity'].find(sort => sort === params.get('sort')) ?? 'activity',
        direction: params.get('direction') === 'asc' ? 'asc' as const : 'desc' as const,
        page: Math.min(100000, Math.max(1, Math.floor(Number(params.get('page')) || 1))),
      })),
      distinctUntilChanged((a, b) => a.query === b.query && a.segment === b.segment && a.page === b.page &&
        a.channel === b.channel && a.sort === b.sort && a.direction === b.direction),
      switchMap(filters => this.refresh.pipe(
        startWith(undefined),
        switchMap(() => {
          this.query.set(filters.query);
          this.segment.set(filters.segment);
          this.channel.set(filters.channel);
          this.sort.set(filters.sort);
          this.direction.set(filters.direction);
          this.loading.set(true);
          this.failed.set(false);
          return this.api.list({ ...filters, segment: filters.segment.value }).pipe(
            catchError(() => of(null)),
          );
        }),
      )),
      takeUntilDestroyed(),
    ).subscribe(result => {
      this.loading.set(false);
      this.failed.set(result === null);
      this.result.set(result);
      if (result && this.selection().size) {
        this.selection.update(selection => {
          const next = new Map(selection);
          for (const customer of result.items) {
            if (next.has(customer.key)) next.set(customer.key, customer);
          }
          return next;
        });
      }
    });

    this.searchChanges.pipe(debounceTime(250), takeUntilDestroyed()).subscribe(query => {
      if (this.query() === query) this.update({ q: query.trim() || null, page: null }, true);
    });
  }

  protected search(value: string) {
    this.query.set(value.slice(0, 120));
    this.searchChanges.next(this.query());
  }

  protected chooseSegment(segment: string) {
    this.filtersOpen.set(false);
    this.update({ q: this.query().trim() || null, segment: segment === 'all' ? null : segment, page: null });
  }

  protected clearFilters() {
    this.query.set('');
    this.filtersOpen.set(false);
    this.update({ q: null, segment: null, channel: null, page: null });
  }

  protected chooseFilter(option: string) {
    const [filter, value] = option.split(':');
    if (filter === 'segment') {
      this.chooseSegment(value);
    } else if (filter === 'channel') {
      this.filtersOpen.set(false);
      this.update({ channel: this.channel() === value ? null : value, q: this.query().trim() || null, page: null });
    }
  }

  protected removeFilter(filter: string) {
    this.update({ [filter]: null, q: this.query().trim() || null, page: null });
  }

  protected sortBy(column: string) {
    const direction = this.sort() === column
      ? (this.direction() === 'asc' ? 'desc' : 'asc')
      : (column === 'name' ? 'asc' : 'desc');
    this.setSort(column, direction);
  }

  protected setSort(column: string, direction: 'asc' | 'desc') {
    this.update({ sort: column, direction, q: this.query().trim() || null, page: null });
  }

  protected moveColumn(move: { source: string; target: string }) {
    const order = moveCatalogColumn(this.columnControls(), columns, move);
    if (order !== undefined) this.update({ columns: order }, true);
  }

  protected toggleColumn(id: string) {
    const hidden = new Set(this.hiddenColumns());
    if (!hidden.delete(id)) hidden.add(id);
    this.update({ hideColumns: [...hidden].join(',') || null }, true);
  }

  protected resetView() {
    this.update({ columns: null, hideColumns: null, sort: null, direction: null, page: null, q: this.query().trim() || null });
  }

  protected columnSort(column: string) {
    return this.sort() === column ? (this.direction() === 'asc' ? 'ascending' : 'descending') : null;
  }

  protected filterKeydown(event: KeyboardEvent, input: HTMLInputElement) {
    if (event.defaultPrevented) return;
    if (event.key === 'Escape' && this.filtersOpen()) {
      input.focus();
      this.filtersOpen.set(false);
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const options = Array.from(input.parentElement?.querySelectorAll<HTMLElement>('[data-filter-option]') ?? []);
    const index = options.findIndex(option => option === event.target);
    if (!options.length || (event.target !== input && index === -1)) return;
    event.preventDefault();
    const next = index === -1
      ? (event.key === 'ArrowDown' ? 0 : options.length - 1)
      : (index + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
    options[next].focus();
  }

  protected closeSearchOnBlur(event: FocusEvent) {
    if (event.currentTarget instanceof HTMLElement &&
      (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget))) {
      this.filtersOpen.set(false);
    }
  }

  protected changePage(page: number) {
    this.update({ page: page === 1 ? null : page });
  }

  protected selectCustomers(customers: readonly CustomerSummary[], checked: boolean) {
    const next = new Map(this.selection());
    for (const customer of customers) {
      if (checked) next.set(customer.key, customer);
      else next.delete(customer.key);
    }
    this.selection.set(next);
    if (!next.size) this.showOnlySelected.set(false);
  }

  protected clearSelection() {
    this.selection.set(new Map());
    this.showOnlySelected.set(false);
  }

  protected exportSelection() {
    this.exportCustomers([...this.selection().values()]);
  }

  protected exportPage() {
    this.exportCustomers(this.result()?.items ?? []);
  }

  private exportCustomers(customers: readonly CustomerSummary[]) {
    if (!customers.length) return;
    // Keep user-entered contact fields inert when opened in a spreadsheet.
    const textCell = (value: string) => /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/u.test(value) ? "'" + value : value;
    downloadCsv('clientes-agopify.csv',
      ['Cliente', 'Teléfonos', 'Correos', 'Canales', 'Última actividad', 'Pedidos', 'Pedidos pagados', 'Total pagado'],
      customers.map(customer => [
        textCell(customer.name ?? ''), textCell(customer.phones.join(' · ')), textCell(customer.emails.join(' · ')),
        customer.channels.map(channel => this.channelLabels[channel] ?? channel).join(' · '),
        customer.lastActivityAt, customer.orderCount, customer.paidOrderCount,
        customer.totals.map(total => this.formatMoney(total.totalCents, total.currency)).join(' · '),
      ]));
  }

  protected openCreate() {
    this.createForm.reset();
    this.createError.set(false);
    this.createOpen.set(true);
  }

  protected closeCreate() {
    if (!this.creating()) this.createOpen.set(false);
  }

  protected async createCustomer() {
    if (this.creating()) return;
    this.createForm.markAllAsTouched();
    if (this.createForm.invalid) return;
    const { name, phone, email } = this.createForm.getRawValue();
    this.creating.set(true);
    this.createError.set(false);
    try {
      const customer = await firstValueFrom(this.api.create({
        name: name.trim(), phone: phone.trim() || undefined, email: email.trim() || undefined,
      }));
      this.createOpen.set(false);
      this.retry();
      void this.router.navigate(['/customers', customer.key]);
    } catch {
      this.createError.set(true);
    } finally {
      this.creating.set(false);
    }
  }

  protected retry() {
    this.refresh.next();
  }

  private update(queryParams: Record<string, string | number | null>, replaceUrl = false) {
    void this.router.navigate([], { relativeTo: this.route, queryParams, queryParamsHandling: 'merge', replaceUrl });
  }
}
