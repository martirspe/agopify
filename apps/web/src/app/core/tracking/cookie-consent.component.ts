import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ConsentService } from './consent.service';
import { SiteTrackingService } from './site-tracking.service';

@Component({
  selector: 'app-cookie-consent',
  imports: [RouterLink],
  templateUrl: './cookie-consent.component.html',
  styleUrl: './cookie-consent.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CookieConsentComponent {
  readonly consent = inject(ConsentService);
  readonly tracking = inject(SiteTrackingService);
  readonly analytics = signal(false);
  readonly advertising = signal(false);

  configure(): void {
    const current = this.consent.preferences();
    this.analytics.set(current?.analytics ?? false);
    this.advertising.set(current?.advertising ?? false);
    this.consent.open();
  }

  choose(analytics: boolean, advertising: boolean): void {
    this.consent.save({ analytics, advertising });
    this.tracking.consentChanged();
  }
}
