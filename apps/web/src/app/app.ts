import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { DsConfirmDialogComponent } from '@agopify/ui';
import { CookieConsentComponent } from './core/tracking/cookie-consent.component';
import { SiteTrackingService } from './core/tracking/site-tracking.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, DsConfirmDialogComponent, CookieConsentComponent],
  template: `<router-outlet /><ds-confirm-dialog /><app-cookie-consent />`,
  styles: `
    :host {
      display: block;
      min-height: 100vh;
    }
  `,
})
export class App {
  constructor() { void inject(SiteTrackingService).init(); }
}
