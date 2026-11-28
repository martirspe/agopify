import { environment } from '../../../environments/environment';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ComplaintsBookComponent } from '../legal/complaints-book.component';
import { LEGAL_LINKS } from '../legal/legal-identity';
import { ConsentService } from '../../core/tracking/consent.service';

@Component({
  selector: 'app-marketing-footer',
  imports: [RouterLink, ComplaintsBookComponent],
  templateUrl: './marketing-footer.component.html',
  styleUrl: './marketing-footer.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MarketingFooterComponent {
  readonly consoleUrl = environment.consoleUrl;
  readonly links = LEGAL_LINKS;
  readonly consent = inject(ConsentService);
}
