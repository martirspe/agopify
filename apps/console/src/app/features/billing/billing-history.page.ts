import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DsNotifyDirective, DsLinkComponent, DsButtonComponent, DsDisclosureComponent, DsEmptyStateComponent, DsPageHeaderComponent, DsSelectComponent } from '@agopify/ui';
import { AuthApiService } from '../../core/auth/auth-api.service';
import { BillingApiService, type BillingHistory, type BillingPaymentStatus } from '../../core/api/billing-api.service';
import { billingHistoryCsv, BILLING_STATUS_LABELS } from './billing-history.csv';

@Component({
  selector: 'app-billing-history-page',
  imports: [DsNotifyDirective, DsLinkComponent, RouterLink, DsButtonComponent, DsDisclosureComponent, DsEmptyStateComponent, DsPageHeaderComponent, DsSelectComponent],
  templateUrl: './billing-history.page.html',
  styleUrl: './billing-history.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BillingHistoryPage {
  private readonly api = inject(BillingApiService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly document = inject(DOCUMENT);
  private readonly auth = inject(AuthApiService);
  private request = 0;
  readonly canManage = computed(() => this.auth.isManager());
  readonly loading = signal(true);
  readonly error = signal(false);
  readonly exportError = signal(false);
  readonly history = signal<BillingHistory | null>(null);
  readonly page = signal(1);
  readonly status = signal<BillingPaymentStatus | ''>('');
  readonly labels = BILLING_STATUS_LABELS;
  readonly statuses = Object.keys(BILLING_STATUS_LABELS) as BillingPaymentStatus[];
  readonly pages = computed(() => Math.max(1, Math.ceil((this.history()?.total ?? 0) / 25)));

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe(params => {
      const page = Number(params.get('page') ?? 1);
      const status = params.get('status') as BillingPaymentStatus;
      this.page.set(Number.isInteger(page) && page > 0 && page <= 100000 ? page : 1);
      this.status.set(this.statuses.includes(status) ? status : '');
      void this.load();
    });
  }

  async load(): Promise<void> {
    const request = ++this.request;
    this.loading.set(true);
    this.error.set(false);
    this.exportError.set(false);
    this.history.set(null);
    if (!this.canManage()) { this.loading.set(false); return; }
    try {
      const history = await this.api.getHistory(this.page(), this.status() || undefined);
      if (request === this.request) this.history.set(history);
    } catch {
      if (request === this.request) this.error.set(true);
    } finally {
      if (request === this.request) this.loading.set(false);
    }
  }

  navigate(page: number, status = this.status()): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: { page: page === 1 ? null : page, status: status || null }, queryParamsHandling: 'merge' });
  }

  filter(event: Event): void {
    if (event.target instanceof HTMLSelectElement) this.navigate(1, event.target.value as BillingPaymentStatus | '');
  }

  money(amount: number, currency: string): string {
    return new Intl.NumberFormat('es-PE', { style: 'currency', currency }).format(amount / 100);
  }

  date(value: string): string {
    return new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Lima' }).format(new Date(value));
  }

  exportPage(): void {
    const history = this.history();
    const win = this.document.defaultView;
    if (!history?.items.length || this.loading() || this.error() || !win) return;
    this.exportError.set(false);
    try {
      const url = win.URL.createObjectURL(new Blob([billingHistoryCsv(history.items)], { type: 'text/csv;charset=utf-8' }));
      const link = this.document.createElement('a');
      link.href = url;
      link.download = `agopify-facturacion-pagina-${history.page}.csv`;
      this.document.body.append(link);
      link.click();
      link.remove();
      win.setTimeout(() => win.URL.revokeObjectURL(url), 1000);
    } catch { this.exportError.set(true); }
  }
}
