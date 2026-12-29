import { CurrencyPipe, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DsBannerComponent, DsButtonComponent, DsFormSectionComponent, DsLinkComponent } from '@agopify/ui';
import { MarketingApiService, type MarketingFollowUp } from '../../core/api/marketing-api.service';

@Component({
  selector: 'app-ago-follow-up',
  imports: [CurrencyPipe, DatePipe, RouterLink, DsBannerComponent, DsButtonComponent, DsFormSectionComponent, DsLinkComponent],
  templateUrl: './ago-follow-up.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgoFollowUpComponent {
  private readonly api = inject(MarketingApiService);
  readonly channelId = input.required<string>();
  protected readonly report = signal<MarketingFollowUp | null>(null);
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);

  protected async load() {
    if (this.busy()) return;
    this.report.set(null);
    this.failed.set(false);
    this.busy.set(true);
    try {
      this.report.set(await this.api.followUp(this.channelId()));
    } catch {
      this.failed.set(true);
    } finally {
      this.busy.set(false);
    }
  }
}
