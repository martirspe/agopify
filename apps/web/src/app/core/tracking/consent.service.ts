import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';

export type ConsentPreferences = { analytics: boolean; advertising: boolean };
const KEY = 'agopify-site-consent-v1';
const MAX_AGE = 60 * 60 * 24 * 180;

@Injectable({ providedIn: 'root' })
export class ConsentService {
  private readonly document = inject(DOCUMENT);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly choice = signal<ConsentPreferences | null>(null);
  readonly preferences = this.choice.asReadonly();
  readonly pending = computed(() => this.choice() === null);
  readonly settingsOpen = signal(false);

  hydrate(): void {
    if (!this.browser) return;
    try {
      const match = this.document.cookie.match(/(?:^|; )agopify-site-consent-v1=([^;]*)/);
      const raw = match ? decodeURIComponent(match[1]) : localStorage.getItem(KEY);
      const value: unknown = JSON.parse(raw ?? 'null');
      if (value && typeof value === 'object' && 'analytics' in value && 'advertising' in value &&
          typeof value.analytics === 'boolean' && typeof value.advertising === 'boolean') {
        const choice = { analytics: value.analytics, advertising: value.advertising };
        this.choice.set(choice);
        this.clearRevokedCookies(choice);
      }
    } catch { /* A blocked or invalid preference leaves consent pending. */ }
  }

  save(value: ConsentPreferences): void {
    const choice = { analytics: value.analytics === true, advertising: value.advertising === true };
    this.choice.set(choice);
    this.settingsOpen.set(false);
    if (!this.browser) return;
    const encoded = encodeURIComponent(JSON.stringify(choice));
    try { localStorage.setItem(KEY, JSON.stringify(choice)); } catch { /* Session-only preference. */ }
    try {
      const secure = this.document.location?.protocol === 'https:' ? '; Secure' : '';
      this.document.cookie = `${KEY}=${encoded}; Path=/; Max-Age=${MAX_AGE}; SameSite=Lax${secure}`;
    } catch { /* Session-only preference. */ }
    this.clearRevokedCookies(choice);
  }

  open(): void { this.settingsOpen.set(true); }

  private clearRevokedCookies(choice: ConsentPreferences): void {
    try {
      const names = this.document.cookie.split(';').map((part) => part.trim().split('=')[0]);
      for (const name of names) {
        const analytics = /^_ga(?:_|$)/.test(name);
        const advertising = /^(_fbp|_fbc|_ttp|ttcsid(?:_|$))/.test(name);
        if ((!choice.analytics && analytics) || (!choice.advertising && advertising)) {
          this.document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Lax`;
          this.document.cookie = `${name}=; Path=/; Domain=${this.document.location.hostname}; Max-Age=0; SameSite=Lax`;
        }
      }
    } catch { /* Browser storage policies may prevent cleanup. */ }
  }
}
