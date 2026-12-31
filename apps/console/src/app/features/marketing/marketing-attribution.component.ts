import { CurrencyPipe, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, Injector, input, signal } from '@angular/core';
import { DsBannerComponent, DsButtonComponent, DsSelectComponent } from '@agopify/ui';
import { AttributionFiltersComponent } from './attribution-filters.component';
import { MarketingApiService, type AttributionModel, type AttributionReport, type AttributionSource } from '../../core/api/marketing-api.service';
import { StoreApiService } from '../../core/api/store-api.service';

@Component({
  selector: 'app-marketing-attribution',
  imports: [CurrencyPipe, DatePipe, DsBannerComponent, DsButtonComponent, DsSelectComponent, AttributionFiltersComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="tw:grid tw:min-w-0 tw:gap-2">
      <h3 class="tw:m-0 tw:text-body">Atribución de pedidos</h3>
      <app-attribution-filters [busy]="busy()" [attributionModel]="model()" [windowDays]="windowDays()"
        (attributionModelChange)="model.set($event); report.set(null)"
        (windowDaysChange)="windowDays.set($event); report.set(null)" />
      @if (model() !== 'DIRECT') {
        <p class="tw:m-0 tw:text-caption">Las asistencias cuentan pedidos pagados que tuvieron otro contacto principal. Los ingresos se asignan al contacto principal.</p>
      }
      <div class="tw:flex tw:flex-wrap tw:gap-2">
        @if (revision()) {
          <label class="tw:grid tw:gap-1 tw:text-body">Variante del enlace
            <ds-select><select #choice class="tw:console-field" [value]="variant()" [disabled]="busy()"
              (change)="variant.set($any(choice.value)); link.set(null)">
              <option value="">Sin variante</option>
              <option value="A">A</option>
              <option value="B">B</option>
            </select></ds-select>
          </label>
          <ds-button variant="secondary" [disabled]="busy()" (click)="issue()">Generar enlace de 7 días</ds-button>
        }
        <ds-button variant="secondary" [disabled]="busy()" (click)="load()">Consultar pedidos atribuidos</ds-button>
      </div>
      @if (error()) { <ds-banner tone="critical">{{ error() }}</ds-banner> }
      @if (link(); as reference) {
        <label class="tw:grid tw:min-w-0 tw:gap-1 tw:text-body">
          Enlace de tienda · Vence el {{ reference.expiresAt | date:'dd/MM/yyyy HH:mm' }}
          <input class="tw:console-field tw:w-full" readonly [value]="reference.url" (focus)="$any($event.target).select()" />
        </label>
        <p class="tw:m-0 tw:text-caption">El comprador decide si vincula el pedido al enlace al finalizar la compra.</p>
      }
      @if (report(); as data) {
        @for (item of data.items; track item.revision + item.currency) {
          <p class="tw:m-0 tw:text-body">
            {{ source() === 'campaign' ? 'Revisión' : 'Versión' }} {{ item.revision }}
            · Pedidos {{ item.orders }} · Conversiones pagadas {{ item.conversions }}
            · Ingresos brutos {{ item.grossCents / 100 | currency:item.currency }}
            · Reembolsos y contracargos {{ item.refundedCents / 100 | currency:item.currency }}
            · Ingresos netos {{ item.netCents / 100 | currency:item.currency }}
            @if (item.assistedConversions !== undefined) { · Conversiones asistidas {{ item.assistedConversions }} }
          </p>
        } @empty {
          <p class="tw:m-0 tw:text-body">Sin pedidos atribuidos.</p>
        }
      }
    </div>
  `,
})
export class MarketingAttributionComponent {
  readonly source = input.required<AttributionSource>();
  readonly originId = input.required<string>();
  readonly revision = input.required<number | null>();
  private readonly api = inject(MarketingApiService);
  private readonly injector = inject(Injector);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly link = signal<{ url: string; expiresAt: string } | null>(null);
  protected readonly report = signal<AttributionReport | null>(null);
  protected readonly model = signal<AttributionModel>('DIRECT');
  protected readonly windowDays = signal(7);
  protected readonly variant = signal<'' | 'A' | 'B'>('');

  ngOnChanges() {
    this.variant.set('');
    this.link.set(null);
    this.report.set(null);
    this.error.set('');
  }

  protected async issue() {
    const revision = this.revision();
    if (!revision || this.busy()) return;
    const id = this.originId();
    this.busy.set(true);
    this.error.set('');
    try {
      const store = await this.injector.get(StoreApiService).get();
      if (!store.availability.public) {
        this.error.set('Publica la tienda para generar el enlace.');
        return;
      }
      const reference = await this.api.issueReference(this.source(), id, revision, this.variant() || undefined);
      if (id !== this.originId() || revision !== this.revision()) return;
      const url = new URL(store.url);
      url.searchParams.set('marketingRef', reference.token);
      this.link.set({ url: url.toString(), expiresAt: reference.expiresAt });
    } catch {
      this.error.set('No pudimos generar el enlace. Comprueba la tienda y la versión publicada.');
    } finally {
      this.busy.set(false);
    }
  }

  protected async load() {
    if (this.busy()) return;
    const id = this.originId();
    this.busy.set(true);
    this.error.set('');
    try {
      const report = await this.api.attribution(this.source(), id, this.model(), this.windowDays());
      if (id === this.originId()) this.report.set(report);
    } catch {
      this.error.set('No pudimos consultar los pedidos atribuidos.');
    } finally {
      this.busy.set(false);
    }
  }
}
