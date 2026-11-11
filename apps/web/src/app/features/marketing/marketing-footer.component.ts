import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DsIconComponent } from '@agopify/ui';
import { LEGAL_LINKS, PLATFORM_LEGAL } from '../legal/legal-identity';

@Component({
  selector: 'app-marketing-footer',
  imports: [RouterLink, DsIconComponent],
  templateUrl: './marketing-footer.component.html',
  styleUrl: './marketing-footer.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingFooterComponent {
  readonly legal = PLATFORM_LEGAL;
  readonly links = LEGAL_LINKS;
}
