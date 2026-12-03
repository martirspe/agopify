import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { DsLinkComponent, DsDisclosureComponent, DsEmptyStateComponent, DsFormSectionComponent, DsIconComponent } from '@agopify/ui';
import type { PlatformOverview } from '../../core/api/platform-api.service';
import { MetricsChartDirective } from '../../shared/metrics-chart.directive';

const states = [
  { key: 'active', filter: 'active', label: 'Planes activos', color: 'success-text', dot: 'tw:bg-success-text' },
  { key: 'trials', filter: 'trial', label: 'En prueba', color: 'info-text', dot: 'tw:bg-info-text' },
  { key: 'expired', filter: 'expired', label: 'Vencidos', color: 'warning-text', dot: 'tw:bg-warning-text' },
  { key: 'suspended', filter: 'suspended', label: 'Suspendidos', color: 'danger-text', dot: 'tw:bg-danger-text' },
] as const;

@Component({
  selector: 'app-platform-overview',
  imports: [
    DsLinkComponent,
    DatePipe,
    NgTemplateOutlet,
    RouterLink,
    DsDisclosureComponent,
    DsEmptyStateComponent,
    DsFormSectionComponent,
    DsIconComponent,
    MetricsChartDirective,
  ],
  templateUrl: './platform-overview.component.html',
  styleUrl: './platform-overview.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlatformOverviewComponent {
  readonly overview = input.required<PlatformOverview>();
  readonly canGrantBilling = input.required<boolean>();
  protected readonly number = new Intl.NumberFormat('es-PE');
  private readonly percent = new Intl.NumberFormat('es-PE', { style: 'percent', maximumFractionDigits: 1 });

  protected readonly statuses = computed(() => {
    const overview = this.overview();
    return states.map((state) => ({
      ...state,
      count: overview[state.key],
      share: this.percent.format(overview.total ? overview[state.key] / overview.total : 0),
    }));
  });
  protected readonly registrationsTotal = computed(() =>
    this.overview().registrationsByDay?.reduce((total, { count }) => total + count, 0) ?? 0,
  );
}
