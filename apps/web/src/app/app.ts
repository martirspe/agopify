import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { CookieConsentComponent } from './core/tracking/cookie-consent.component';
import { SiteTrackingService } from './core/tracking/site-tracking.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, CookieConsentComponent],
  template: `<router-outlet /><app-cookie-consent />`,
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
