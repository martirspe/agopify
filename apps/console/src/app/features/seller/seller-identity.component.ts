import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { DsIconComponent } from '@agopify/ui';
import type { SalesAgentSummaryDto } from '../../core/api/agents-api.service';

@Component({
  selector: 'app-seller-identity',
  imports: [DsIconComponent],
  templateUrl: './seller-identity.component.html',
  host: { class: 'tw:block tw:min-w-0' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SellerIdentityComponent {
  readonly agent = input.required<SalesAgentSummaryDto>();
  readonly busy = input(false);
}
