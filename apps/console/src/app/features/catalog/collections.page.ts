import {
  DsCatalogFilterChipsComponent,
  DsCatalogFilterPanelComponent,
  DsCatalogIndexComponent,
  DsCatalogIndexControlsComponent,
  DsCatalogIndexEntryDirective,
  DsCatalogIndexHeadingComponent,
  DsCatalogIndexListComponent,
  DsCatalogIndexQueryDirective,
  DsCatalogIndexRowComponent,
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
import { resizeImage } from '../../core/media/resize-image';

@Component({
  imports: [
    CatalogColumnControlsComponent,
    DsCatalogFilterChipsComponent,
    DsCatalogFilterPanelComponent,
    DsCatalogIndexComponent,
    DsCatalogIndexControlsComponent,
    DsCatalogIndexEntryDirective,
    DsCatalogIndexHeadingComponent,
    DsCatalogIndexListComponent,
    DsCatalogIndexQueryDirective,
    DsCatalogIndexRowComponent,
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
    { value: 'all', label: 'Todas' },
    { value: 'published', label: 'Publicadas' },
    { value: 'hidden', label: 'Ocultas' },
  ];
  readonly filterLabel = computed(() => this.filters.find(option => option.value === this.filter())?.label);
  readonly filter = computed(() => {
    const value = this.params().get('estado');
    return value === 'published' || value === 'hidden' ? value : 'all';
  });
  readonly filterChips = computed(() => this.filter() === 'all' ? [] : [
    { key: 'estado', label: 'Estado es ' + this.filterLabel() },
  ]);
  readonly filterOptions = computed(() => this.filters.map(option => ({
    ...option,
    selected: option.value === this.filter(),
  })));
  readonly descending = signal(false);
  readonly showImage = signal(true);
  readonly showCount = signal(true);
  readonly showStore = signal(true);
  readonly viewColumns = [
    { id: 'imagen', label: 'Imagen', visible: this.showImage },
    { id: 'productos', label: 'Productos', visible: this.showCount },
    { id: 'tienda', label: 'Tienda', visible: this.showStore },
  ];
  readonly orderedColumns = computed(() => orderCatalogColumns(this.viewColumns, this.params().get('columnas')));
  readonly columnControls = computed(() => this.orderedColumns().map(({ id, label, visible }) => ({ id, label, shown: visible() })));
  readonly visibleColumns = computed(() => this.orderedColumns().filter(column => column.visible()));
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

  setFilters(queryParams: { q?: string | null; estado?: string | null }): void {
    this.selected.set([]);
    void this.router.navigate([], { relativeTo: this.route, queryParams, queryParamsHandling: 'merge', replaceUrl: true });
  }

  moveColumn(move: { source: string; target: string }): void {
    const columns = moveCatalogColumn(this.orderedColumns(), this.viewColumns, move);
    if (columns === undefined) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { columnas: columns },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  toggleColumn(id: string): void {
    this.viewColumns.find(column => column.id === id)?.visible.update(shown => !shown);
  }

  setStatus(value: string): void {
    this.setFilters({ estado: value === 'all' ? null : value });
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
