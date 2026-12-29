import { CurrencyPipe, DatePipe, NgTemplateOutlet, PercentPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { DsBannerComponent, DsButtonComponent, DsFormSectionComponent, DsSelectComponent } from '@agopify/ui';
import {
  MarketingApiService,
  type AttributionModel,
  type MarketingDashboard,
  type MarketingComparison,
  type MarketingDimension,
} from '../../core/api/marketing-api.service';
import { AttributionFiltersComponent } from './attribution-filters.component';
import { comparePeriods, dashboardInsights, segmentInsights } from './ago-campaign-insights';

@Component({
  selector: 'app-marketing-dashboard',
  imports: [CurrencyPipe, DatePipe, PercentPipe, NgTemplateOutlet, DsBannerComponent,
    DsButtonComponent, DsFormSectionComponent, DsSelectComponent, AttributionFiltersComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './marketing-dashboard.component.html',
})
export class MarketingDashboardComponent {
  private readonly api = inject(MarketingApiService);
  protected readonly model = signal<AttributionModel>('DIRECT');
  protected readonly windowDays = signal(7);
  protected readonly days = signal(30);
  protected readonly dimension = signal<MarketingDimension>('origin');
  protected readonly report = signal<MarketingDashboard | null>(null);
  protected readonly dashboardInsights = dashboardInsights;
  protected readonly segmentInsights = segmentInsights;
  protected readonly comparison = signal<MarketingComparison | null>(null);
  protected readonly comparePeriods = comparePeriods;
  protected readonly comparing = signal(false);
  protected readonly comparisonError = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal(false);
  protected readonly visible = signal(20);

  protected reset() {
    this.comparison.set(null);
    this.comparisonError.set(false);
    this.error.set(false);
    this.report.set(null);
    this.visible.set(20);
  }

  protected async compare() {
    if (this.comparing() || !this.report()) return;
    const report = this.report();
    this.comparing.set(true);
    this.comparisonError.set(false);
    try {
      const comparison = await this.api.comparison(this.model(), this.windowDays(), this.days());
      if (this.report() === report) this.comparison.set(comparison);
    } catch {
      if (this.report() === report) this.comparisonError.set(true);
    } finally {
      this.comparing.set(false);
    }
  }

  protected async load() {
    if (this.busy()) return;
    this.reset();
    this.busy.set(true);
    try {
      this.report.set(await this.api.dashboard(this.model(), this.windowDays(), this.days(), this.dimension()));
    } catch {
      this.error.set(true);
    } finally {
      this.busy.set(false);
    }
  }
}
