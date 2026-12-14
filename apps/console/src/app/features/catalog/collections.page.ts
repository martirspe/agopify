import {
  DsCatalogFilterChipsComponent,
  DsCatalogFilterPanelComponent,
  DsCatalogIndexComponent,
  DsCatalogIndexControlsComponent,
  DsCatalogIndexQueryDirective,
  DsCatalogIndexSearchComponent,
  DsCatalogIndexSelectorComponent,
  DsCatalogIndexThumbnailComponent,
  DsCatalogIndexToolbarComponent,
} from '@agopify/ui';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import {
  DsButtonComponent, DsCheckboxComponent, DsEmptyStateComponent, DsFormSectionComponent,
  DsIconComponent, DsMenuComponent, DsPageHeaderComponent,
  DsSaveBarComponent, DsSelectComponent, DsNotifyDirective, DsToastService,
} from '@agopify/ui';
import { CatalogApiService, type CollectionDto, type ProductDto } from '../../core/api/catalog-api.service';
import { CatalogColumnControlsComponent } from '../../shared/catalog-column-controls.component';
import { moveCatalogColumn, orderCatalogColumns } from '../../shared/catalog-column-order';
import { downloadCsv } from '../../shared/csv-download';
import { resizeImage } from '../../core/media/resize-image';

type CollectionColumn = 'image' | 'products' | 'conditions' | 'channels';

@Component({
  imports: [
    CatalogColumnControlsComponent,
    DsCatalogFilterChipsComponent,
    DsCatalogFilterPanelComponent,
    DsCatalogIndexComponent,
    DsCatalogIndexControlsComponent,
    DsCatalogIndexQueryDirective,
    DsCatalogIndexSearchComponent,
    DsCatalogIndexSelectorComponent,
    DsCatalogIndexThumbnailComponent,
    DsCatalogIndexToolbarComponent,
    FormsModule, DsButtonComponent, DsCheckboxComponent, DsEmptyStateComponent, DsFormSectionComponent,
    DsIconComponent, DsMenuComponent, DsPageHeaderComponent,
    DsSaveBarComponent, DsSelectComponent, DsNotifyDirective,
  ],
  templateUrl: './collections.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CollectionsPage {
  private readonly api = inject(CatalogApiService);
  readonly rows = signal<CollectionDto[]>([]);
  readonly products = signal<ProductDto[]>([]);
  readonly editing = signal<CollectionDto | null>(null);
  readonly busy = signal(false);
  readonly ready = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly params = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });
  readonly query = computed(() => this.params().get('q') ?? '');
  readonly filterPanelOpen = signal(false);
  readonly filters = [
    { value: 'all', label: 'Todas', icon: 'list' as const },
    { value: 'published', label: 'Publicadas', icon: 'eye' as const },
    { value: 'hidden', label: 'Ocultas', icon: 'eyeOff' as const },
  ];
  readonly filterLabel = computed(() => this.filters.find(option => option.value === this.filter())?.label);
  readonly filter = computed(() => {
    const value = this.params().get('status');
    return value === 'published' || value === 'hidden' ? value : 'all';
  });
  readonly filterChips = computed(() => this.filter() === 'all' ? [] : [
    { key: 'status', label: 'Estado es ' + this.filterLabel() },
  ]);
  readonly filterOptions = computed(() => this.filters.map(option => ({
    ...option,
    selected: option.value === this.filter(),
    count: option.value === 'all'
      ? this.rows().length
      : this.rows().filter(row => row.isPublished === (option.value === 'published')).length,
  })));
  readonly descending = computed(() => this.params().get('direction') === 'desc');
  readonly viewColumns = [
    { id: 'image', label: 'Imagen' },
    { id: 'products', label: 'Productos' },
    { id: 'conditions', label: 'Condiciones' },
    { id: 'channels', label: 'Canales de venta' },
  ];
  readonly hiddenColumns = computed(() => new Set((this.params().get('hideColumns') ?? '')
    .split(',').filter((value): value is CollectionColumn => this.viewColumns.some(column => column.id === value))));
  readonly orderedColumns = computed(() => orderCatalogColumns(this.viewColumns, this.params().get('columns')));
  readonly hasColumnOrder = computed(() => this.orderedColumns().some((column, index) => column.id !== this.viewColumns[index]?.id));
  readonly columnControls = computed(() => this.orderedColumns().map(({ id, label }) => ({ id, label, shown: this.columnVisible(id) })));
  readonly visibleColumns = computed(() => this.orderedColumns().filter(column => this.columnVisible(column.id)));
  readonly confirmingDelete = signal(false);
  readonly ids = signal<string[]>([]);
  readonly candidate = signal('');
  readonly selected = signal<string[]>([]);
  readonly byId = computed(() => new Map(this.products().map(product => [product.id, product])));
  readonly visible = computed(() => this.rows()
    .filter(row => row.title.toLocaleLowerCase('es').includes(this.query().trim().toLocaleLowerCase('es'))
      && (this.filter() === 'all' || row.isPublished === (this.filter() === 'published')))
    .sort((a, b) => a.title.localeCompare(b.title, 'es') * (this.descending() ? -1 : 1)));
  readonly allSelected = computed(() => this.visible().length > 0 && this.visible().every(row => this.selected().includes(row.id)));
  readonly file = signal<File | null>(null);
  private initialIds: string[] = [];
  private initialImage: string | null = null;

  constructor() { void this.load(); }

  setFilters(queryParams: { q?: string | null; status?: string | null }): void {
    this.selected.set([]);
    void this.router.navigate([], { relativeTo: this.route, queryParams, queryParamsHandling: 'merge', replaceUrl: true });
  }

  moveColumn(move: { source: string; target: string }): void {
    const columns = moveCatalogColumn(this.orderedColumns(), this.viewColumns, move);
    if (columns === undefined) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { columns: columns },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  columnVisible(id: string): boolean {
    return !this.hiddenColumns().has(id as CollectionColumn);
  }

  toggleColumn(id: string): void {
    if (!this.viewColumns.some(column => column.id === id)) return;
    const hidden = new Set(this.hiddenColumns());
    if (hidden.has(id as CollectionColumn)) hidden.delete(id as CollectionColumn);
    else hidden.add(id as CollectionColumn);
    const value = this.viewColumns.filter(column => hidden.has(column.id as CollectionColumn)).map(column => column.id).join(',');
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { hideColumns: value || null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  toggleSort(): void {
    this.setDirection(this.descending() ? 'asc' : 'desc');
  }

  resetView(): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { direction: null, hideColumns: null, columns: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  setDirection(value: string): void {
    if (value !== 'asc' && value !== 'desc') return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { direction: value === 'asc' ? null : value },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  exportCsv(): void {
    downloadCsv('colecciones-agopify.csv', ['Título', 'URL', 'Descripción', 'Productos', 'Condiciones', 'Canales de venta'],
      this.visible().map(row => [row.title, row.handle, row.description, row._count?.products ?? 0,
        'Selección manual', row.isPublished ? 'Tienda online' : 'No publicada']));
  }

  setStatus(value: string): void {
    this.setFilters({ status: value === 'all' ? null : value });
    this.filterPanelOpen.set(false);
  }

  onSearchFocusOut(event: FocusEvent): void {
    const search = event.currentTarget;
    if (search instanceof HTMLElement && event.relatedTarget instanceof Node && search.contains(event.relatedTarget)) return;
    this.filterPanelOpen.set(false);
  }

  async load() {
    await this.run('No pudimos cargar las colecciones.', async () => {
      this.rows.set(await this.api.listCollections());
      this.selected.set([]);
      this.ready.set(true);
    });
  }

  async open(id?: string) {
    await this.run('No pudimos abrir la colección.', async () => {
      const [products, record] = await Promise.all([
        this.api.list(),
        id ? this.api.collection(id) : Promise.resolve({
          id: '', title: '', handle: '', description: '', imageUrl: null, sortOrder: 0,
          isPublished: false, productIds: [],
        }),
      ]);
      this.products.set(products);
      this.initialIds = record.productIds ?? [];
      this.initialImage = record.imageUrl ?? null;
      this.ids.set(this.initialIds);
      this.candidate.set('');
      this.file.set(null);
      this.confirmingDelete.set(false);
      this.notice.set('');
      this.editing.set({ ...record });
    });
  }

  toggle(id: string, checked: boolean) {
    this.selected.update(ids => checked ? [...new Set([...ids, id])] : ids.filter(item => item !== id));
  }

  toggleVisible(checked: boolean) {
    for (const row of this.visible()) this.toggle(row.id, checked);
  }

  async publishSelected(isPublished: boolean) {
    const ids = this.visible().filter(row => this.selected().includes(row.id)).map(row => row.id);
    await this.run('Algunas colecciones no se actualizaron. Revisa su estado e inténtalo de nuevo.', async () => {
      const results = await Promise.allSettled(ids.map(id => this.api.setCollectionVisibility(id, isPublished)));
      this.rows.set(await this.api.listCollections());
      const failed = ids.filter((_, index) => results[index].status === 'rejected');
      this.selected.set(failed);
      if (failed.length) throw new Error();
      this.notice.set(isPublished ? 'Colecciones publicadas.' : 'Colecciones ocultas.');
    });
  }

  remove(id: string) {
    this.ids.update(ids => ids.filter(item => item !== id));
  }

  move(index: number, offset: number) {
    const next = [...this.ids()];
    const target = index + offset;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    this.ids.set(next);
  }

  async deleteCollection() {
    const id = this.editing()?.id;
    if (!id || !this.confirmingDelete()) return;
    await this.run('No pudimos eliminar la colección.', async () => {
      await this.api.deleteCollection(id);
      this.rows.update(rows => rows.filter(row => row.id !== id));
      this.selected.update(ids => ids.filter(item => item !== id));
      this.editing.set(null);
      this.notice.set('Colección eliminada.');
    });
  }

  hasChanges(formDirty: boolean | null) {
    const row = this.editing();
    const ids = this.ids();
    return !!formDirty || !!this.file() || (row?.imageUrl ?? null) !== this.initialImage
      || ids.length !== this.initialIds.length || ids.some((id, index) => id !== this.initialIds[index]);
  }

  async save() {
    const row = this.editing();
    if (!row) return;
    const title = row.title.trim();
    const handle = row.handle.trim() || title.normalize('NFD').replace(/\p{M}/gu, '')
      .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80).replace(/-$/, '');
    if (title.length < 2 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(handle) || handle.length < 2) {
      this.error.set('Escribe un título y una URL válidos.');
      return;
    }
    await this.run('No pudimos guardar la colección. Revisa que la URL sea única y que la imagen sea válida.', async () => {
      let imageUrl = row.imageUrl ?? null;
      const file = this.file();
      if (file) {
        const image = await resizeImage(file);
        imageUrl = (await this.api.uploadMedia(image.contentType, image.data)).url;
        row.imageUrl = imageUrl;
        this.file.set(null);
      }
      await this.api.saveCollection({
        title, handle, imageUrl, description: row.description,
        isPublished: row.isPublished, productIds: this.ids(),
      }, row.id || undefined);
      this.editing.set(null);
      this.notice.set('Colección guardada.');
      this.rows.set(await this.api.listCollections());
    });
  }

  private async run(message: string, action: () => Promise<void>) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try { await action(); }
    catch { this.error.set(message); }
    finally { this.busy.set(false); }
  }
}
