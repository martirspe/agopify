import { environment } from '../../../environments/environment';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DsDisclosureComponent, DsIconComponent, DsLinkComponent } from '@agopify/ui';
import { LEGAL_LINKS } from '../legal/legal-identity';
import {
  MARKETING_INCLUDED_IN_ALL,
  MARKETING_PLANS,
  MARKETING_QUESTIONS,
} from './marketing-content';

@Component({
  selector: 'app-marketing-pricing',
  imports: [RouterLink, DsDisclosureComponent, DsIconComponent, DsLinkComponent],
  templateUrl: './marketing-pricing.component.html',
  styleUrl: './marketing-pricing.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingPricingComponent {
  readonly consoleUrl = environment.consoleUrl;
  readonly plans = MARKETING_PLANS;
  readonly includedInAll = MARKETING_INCLUDED_IN_ALL;
  readonly questions = MARKETING_QUESTIONS;
  readonly links = LEGAL_LINKS;
}
