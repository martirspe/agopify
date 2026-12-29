import { CurrencyPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { DsBannerComponent, DsButtonComponent, DsSelectComponent } from '@agopify/ui';
import { MarketingApiService, type MarketingProduct, type ProductRecommendations } from '../../core/api/marketing-api.service';

@Component({
  selector: 'app-ago-products',
  imports: [CurrencyPipe, DsBannerComponent, DsButtonComponent, DsSelectComponent],
  templateUrl: './ago-products.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgoProductsComponent {
  private readonly api = inject(MarketingApiService);
  protected readonly products = signal<MarketingProduct[] | null>(null);
  protected readonly report = signal<ProductRecommendations | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly reasons: Record<ProductRecommendations['items'][number]['reason'], string> = {
    'bought-together': 'Comprado junto al producto de referencia en los últimos 90 días',
    'upgrade': 'Alternativa de mayor precio o conjunto que incluye el producto',
    'category-affinity': 'Afinidad con el catálogo del producto de referencia',
  };

  protected async search(q: string) {
    if (this.busy() || !q.trim()) return;
    this.products.set(null);
    this.report.set(null);
    this.error.set('');
    this.busy.set(true);
    try {
      this.products.set(await this.api.searchProducts(q.trim()));
    } catch {
      this.error.set('No pudimos consultar el catálogo publicado.');
    } finally {
      this.busy.set(false);
    }
  }

  protected async recommend(handle: string) {
    if (this.busy() || !handle) return;
    this.report.set(null);
    this.error.set('');
    this.busy.set(true);
    try {
      this.report.set(await this.api.recommendProducts(handle));
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 404) {
        this.products.set(null);
        this.error.set('El producto ya no está disponible. Vuelve a buscarlo.');
      } else {
        this.error.set('No pudimos consultar las recomendaciones de Ago.');
      }
    } finally {
      this.busy.set(false);
    }
  }
}
