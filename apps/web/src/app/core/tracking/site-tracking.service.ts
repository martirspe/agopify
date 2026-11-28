import { environment } from '../../../environments/environment';
import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { ConsentService } from './consent.service';

type TrackingConfig = { ga4: string; meta: string; tiktok: string; capi: boolean };
type Tracker = (...args: unknown[]) => void;
type TrackingWindow = Window & { dataLayer?: unknown[]; gtag?: Tracker; fbq?: Tracker & { queue?: unknown[]; callMethod?: Tracker }; _fbq?: unknown; ttq?: Record<string, unknown> & unknown[]; TiktokAnalyticsObject?: string };

@Injectable({ providedIn: 'root' })
export class SiteTrackingService {
  private readonly document = inject(DOCUMENT);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly router = inject(Router);
  private readonly consent = inject(ConsentService);
  private config: TrackingConfig | null = null;
  private gaLoaded = false;
  private metaLoaded = false;
  private tiktokLoaded = false;
  private lastPage = '';
  readonly configured = signal(false);
  readonly analyticsAvailable = signal(false);
  readonly advertisingAvailable = signal(false);

  async init(): Promise<void> {
    if (!this.browser) return;
    this.consent.hydrate();
    try {
      const response = await fetch('/tracking-config', { credentials: 'same-origin', cache: 'no-store' });
      if (!response.ok) return;
      const config = await response.json() as TrackingConfig;
      this.config = {
        ga4: /^G-[A-Z0-9]{4,14}$/.test(config.ga4) ? config.ga4 : '',
        meta: /^\d{10,20}$/.test(config.meta) ? config.meta : '',
        tiktok: /^[A-Z0-9]{8,64}$/.test(config.tiktok) ? config.tiktok : '',
        capi: config.capi === true,
      };
      this.configured.set(Boolean(this.config.ga4 || this.config.meta || this.config.tiktok));
      this.analyticsAvailable.set(Boolean(this.config.ga4));
      this.advertisingAvailable.set(Boolean(this.config.meta || this.config.tiktok));
      this.applyConsent();
      this.router.events.pipe(filter((event) => event instanceof NavigationEnd)).subscribe(() => {
        setTimeout(() => this.pageView());
      });
      this.document.addEventListener('click', (event) => this.trackPublicLink(event));
      this.pageView();
    } catch { /* Tracking never blocks site navigation. */ }
  }

  consentChanged(): void {
    this.applyConsent();
    this.lastPage = '';
    this.pageView();
  }

  private applyConsent(): void {
    if (!this.config) return;
    const choice = this.consent.preferences();
    const win = this.document.defaultView as TrackingWindow;
    if (this.config.ga4) {
      win.dataLayer ??= [];
      win.gtag ??= function () { win.dataLayer?.push(arguments); };
      if (!this.gaLoaded) {
        win.gtag('consent', 'default', { analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
      }
      win.gtag('consent', 'update', {
        analytics_storage: choice?.analytics ? 'granted' : 'denied',
        ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied',
      });
      if (choice?.analytics && !this.gaLoaded) {
        this.gaLoaded = true;
        win.gtag('js', new Date());
        win.gtag('config', this.config.ga4, { send_page_view: false });
        this.script(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(this.config.ga4)}`);
      }
    }
    if (this.metaLoaded) win.fbq?.('consent', choice?.advertising ? 'grant' : 'revoke');
    if (choice?.advertising && this.config.meta && !this.metaLoaded) {
      this.metaLoaded = true;
      const fbq = function () {
        if (fbq.callMethod) fbq.callMethod.apply(fbq, arguments as unknown as unknown[]);
        else fbq.queue.push(arguments);
      } as Tracker & { queue: unknown[]; callMethod?: Tracker; push?: unknown; loaded?: boolean; version?: string };
      fbq.queue = []; fbq.push = fbq; fbq.loaded = true; fbq.version = '2.0';
      win.fbq = fbq; win._fbq = fbq;
      win.fbq('consent', 'grant');
      win.fbq('init', this.config.meta);
      this.script('https://connect.facebook.net/en_US/fbevents.js');
    }
    if (this.tiktokLoaded) this.tiktokCommand(choice?.advertising ? 'enableCookie' : 'disableCookie');
    if (choice?.advertising && this.config.tiktok && !this.tiktokLoaded) this.loadTikTok(this.config.tiktok);
  }

  private pageView(): void {
    const path = this.document.location?.pathname ?? '';
    if (!this.publicPage(path)) { this.lastPage = ''; return; }
    if (!this.configured() || !this.consent.preferences() || path === this.lastPage) return;
    this.lastPage = path;
    const win = this.document.defaultView as TrackingWindow;
    if (this.consent.preferences()?.analytics) {
      win.gtag?.('event', 'page_view', { page_location: `${this.document.location.origin}${path}`, page_path: path, page_title: this.document.title });
    }
    if (this.consent.preferences()?.advertising) {
      this.metaEvent('PageView', path);
      this.tiktokCommand('page');
    }
  }

  private publicPage(path: string): boolean {
    return path === '/' || path === '/legal' || ['/terminos', '/privacidad', '/cookies', '/planes-pagos-y-reembolsos', '/tratamiento-de-datos', '/uso-aceptable'].includes(path);
  }

  private trackPublicLink(event: MouseEvent): void {
    if (!this.publicPage(this.document.location?.pathname ?? '') || !this.consent.preferences()) return;
    const target = event.target;
    const link = target instanceof Element ? target.closest('a[href]') : null;
    if (!link) return;
    const href = link.getAttribute('href') ?? '';
    const kind = (href === '/auth/register' || href === environment.consoleUrl + '/auth/register') ? 'signup_intent' : href.startsWith('https://wa.me/') ? 'contact' : null;
    if (!kind) return;
    const win = this.document.defaultView as TrackingWindow;
    if (this.consent.preferences()?.analytics) {
      win.gtag?.('event', kind === 'contact' ? 'contact' : 'select_content', {
        content_type: kind === 'contact' ? 'whatsapp' : 'registration',
      });
    }
    if (this.consent.preferences()?.advertising) {
      this.metaEvent(kind === 'contact' ? 'Contact' : 'SignupIntent', this.document.location.pathname);
      const track = win.ttq?.['track'];
      if (typeof track === 'function') track(kind === 'contact' ? 'Contact' : 'ClickButton', { content_type: kind });
    }
  }

  private metaEvent(name: 'PageView' | 'Contact' | 'SignupIntent', path: string): void {
    if (!this.config?.meta || !this.consent.preferences()?.advertising) return;
    const win = this.document.defaultView as TrackingWindow;
    const eventId = win.crypto.randomUUID();
    win.fbq?.(name === 'SignupIntent' ? 'trackCustom' : 'track', name, {}, { eventID: eventId });
    if (!this.config.capi) return;
    void fetch('/tracking/meta-capi', {
      method: 'POST',
      credentials: 'same-origin',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event_name: name, event_id: eventId, path }),
    }).catch(() => { /* Browser Pixel remains independent of server delivery. */ });
  }

  private loadTikTok(id: string): void {
    this.tiktokLoaded = true;
    const win = this.document.defaultView as TrackingWindow;
    win.TiktokAnalyticsObject = 'ttq';
    const ttq = (win.ttq ?? []) as TrackingWindow['ttq'] & { _i?: Record<string, unknown[]>; _t?: Record<string, number>; _o?: Record<string, object>; _u?: string };
    win.ttq = ttq;
    const methods = ['page', 'track', 'identify', 'instances', 'debug', 'on', 'off', 'once', 'ready', 'alias', 'group', 'enableCookie', 'disableCookie'];
    ttq['methods'] = methods;
    for (const method of methods) ttq[method] = (...args: unknown[]) => ttq.push([method, ...args]);
    const instance = [] as unknown as Record<string, unknown> & unknown[];
    for (const method of methods) instance[method] = (...args: unknown[]) => instance.push([method, ...args]);
    instance['_u'] = 'https://analytics.tiktok.com/i18n/pixel/events.js';
    ttq._i = { [id]: instance }; ttq._t = { [id]: Date.now() }; ttq._o = { [id]: {} };
    ttq._u = instance['_u'] as string;
    ttq['instance'] = (pixelId: string) => ttq._i?.[pixelId];
    this.tiktokCommand('enableCookie');
    this.script(`https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=${encodeURIComponent(id)}&lib=ttq`);
  }

  private tiktokCommand(method: string): void {
    const queue = (this.document.defaultView as TrackingWindow).ttq;
    const command = queue?.[method];
    if (typeof command === 'function') command();
  }

  private script(src: string): void {
    const element = this.document.createElement('script');
    element.async = true;
    element.src = src;
    this.document.head.appendChild(element);
  }
}
