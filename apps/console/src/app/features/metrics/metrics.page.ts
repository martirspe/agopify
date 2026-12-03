import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { DsButtonComponent, DsFormSectionComponent, DsPageHeaderComponent, DsSelectComponent, DsDisclosureComponent, DsEmptyStateComponent, DsIconComponent, DsLinkComponent } from '@agopify/ui';
import { DatePipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { distinctUntilChanged, map } from 'rxjs';
import {
  MetricsApiService,
  MetricsSummary,
  type MetricsTotals,
} from '../../core/api/metrics-api.service';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MetricsChartDirective } from '../../shared/metrics-chart.directive';

const trendMetrics = [
  { key: 'revenueCents', label: 'Ventas pagadas' },
  { key: 'ordersCreated', label: 'Pedidos creados' },
  { key: 'paidOrders', label: 'Pedidos pagados' },
  { key: 'conversations', label: 'Conversaciones nuevas' },
  { key: 'inboundMessages', label: 'Mensajes entrantes' },
  { key: 'agentMessages', label: 'Respuestas de Ago' },
] as const satisfies readonly { key: keyof MetricsTotals; label: string }[];

@Component({
  selector: 'app-metrics-page',
  standalone: true,
  imports: [
    DsButtonComponent,
    DsLinkComponent,
    DsEmptyStateComponent,
    DsIconComponent,
    MetricsChartDirective,
    RouterLink,
    DatePipe, DsFormSectionComponent, DsPageHeaderComponent, DsSelectComponent, DsDisclosureComponent,
  ],
  templateUrl: './metrics.page.html',
  styleUrl: './metrics.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MetricsPage {
  private readonly api = inject(MetricsApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private requestId = 0;

  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly summary = signal<MetricsSummary | null>(null);
  readonly days = signal(7);
  protected readonly trendMetrics = trendMetrics;
  protected readonly selectedMetric = signal<(typeof trendMetrics)[number]>(trendMetrics[0]);
  private readonly number = new Intl.NumberFormat('es-PE');
  private readonly deltaFormat = new Intl.NumberFormat('es-PE', {
    style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero',
  });
  protected readonly trendChart = computed(() => {
    const data = this.summary();
    const { key, label } = this.selectedMetric();
    const currency = key === 'revenueCents' ? data?.currency : undefined;
    return {
      kind: 'trend' as const,
      label,
      currency,
      points: (data?.daily ?? []).map(day => ({
        date: day.date,
        count: key === 'revenueCents' ? day[key] / 100 : day[key],
      })),
    };
  });
  protected readonly highlights = computed(() => {
    const data = this.summary();
    if (!data) return [];
    const previous = data.previous;
    return trendMetrics.slice(0, 4).map(({ key, label }) => {
      const prior = previous?.[key];
      const change = prior ? (data[key] - prior) / prior : 0;
      return {
        key,
        label,
        value: this.formatMetric(data[key], key, data.currency),
        change: prior === undefined
          ? ''
          : prior === 0 && data[key] > 0
            ? 'Sin actividad previa'
            : this.deltaFormat.format(change),
        direction: Math.sign(change),
      };
    });
  });
  protected readonly ordersChart = computed(() => {
    const data = this.summary();
    return [
      { label: 'Creados', count: data?.ordersCreated ?? 0, color: 'info-text' },
      { label: 'Pagados', count: data?.paidOrders ?? 0, color: 'success-text' },
    ];
  });
  protected readonly messagesChart = computed(() => {
    const data = this.summary();
    return [
      { label: 'Entrantes', count: data?.inboundMessages ?? 0, color: 'info-text' },
      { label: 'De Ago', count: data?.agentMessages ?? 0, color: 'success-text' },
    ];
  });

  constructor() {
    this.route.queryParamMap.pipe(
      map(params => params.get('days') === '30' ? 30 : 7),
      distinctUntilChanged(),
      takeUntilDestroyed(),
    ).subscribe(days => void this.load(days));
  }

  changePeriod(event: Event): void {
    if (!(event.target instanceof HTMLSelectElement)) return;
    const days = event.target.value === '30' ? 30 : 7;
    void this.router.navigate([], { relativeTo: this.route, queryParams: { days: days === 7 ? null : days }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  protected changeTrend(event: Event): void {
    if (!(event.target instanceof HTMLSelectElement)) return;
    const value = event.target.value;
    const metric = trendMetrics.find(option => option.key === value);
    if (metric) this.selectedMetric.set(metric);
  }

  protected formatMetric(value: number, key: keyof MetricsTotals, currency: string): string {
    return key === 'revenueCents' ? this.formatMoney(value, currency) : this.number.format(value);
  }

  async load(days = this.days()): Promise<void> {
    if (![7, 30].includes(days) || (this.requestId > 0 && this.loading() && days === this.days())) return;
    const requestId = ++this.requestId;
    this.loading.set(true);
    this.errorMessage.set(null);
    this.days.set(days);
    try {
      const summary = await this.api.summary(days);
      if (requestId === this.requestId) this.summary.set(summary);
    } catch {
      if (requestId === this.requestId) this.errorMessage.set('No pudimos actualizar las métricas. Inténtalo de nuevo.');
    } finally {
      if (requestId === this.requestId) this.loading.set(false);
    }
  }

  formatMoney(cents: number, currency: string): string {
    return new Intl.NumberFormat('es-PE', {
      style: 'currency',
      currency,
    }).format(cents / 100);
  }

  isEmpty(summary: MetricsSummary): boolean {
    return (
      summary.conversations === 0 &&
      summary.ordersCreated === 0 &&
      summary.inboundMessages === 0 &&
      summary.agentMessages === 0 &&
      summary.paidOrders === 0 &&
      summary.revenueCents === 0
    );
  }
}
