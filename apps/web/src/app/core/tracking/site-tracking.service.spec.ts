import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConsentService } from './consent.service';
import { SiteTrackingService } from './site-tracking.service';

afterEach(() => {
  document.cookie = 'agopify-site-consent-v1=; Path=/; Max-Age=0';
  document.querySelectorAll('script[src*="googletagmanager"], script[src*="facebook.net"], script[src*="tiktok.com"]').forEach((script) => script.remove());
  vi.unstubAllGlobals();
  TestBed.resetTestingModule();
});

describe('site tracking consent', () => {
  it('loads each provider only after its own category is allowed', async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => url === '/tracking-config'
      ? { ok: true, json: async () => ({ ga4: 'G-TEST1234', meta: '123456789012345', tiktok: 'ABCDEFGHIJK', capi: true }) }
      : { ok: true });
    vi.stubGlobal('fetch', fetchMock);
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const consent = TestBed.inject(ConsentService);
    const tracking = TestBed.inject(SiteTrackingService);
    await tracking.init();

    const providerScripts = () => document.querySelectorAll('script[src*="googletagmanager"], script[src*="facebook.net"], script[src*="tiktok.com"]');
    expect(consent.pending()).toBe(true);
    expect(providerScripts()).toHaveLength(0);

    document.cookie = '_fbp=fb.1.1700000000000.123456789; Path=/';
    consent.save({ analytics: false, advertising: false });
    tracking.consentChanged();
    expect(providerScripts()).toHaveLength(0);
    expect(document.cookie).not.toContain('_fbp=');

    consent.save({ analytics: true, advertising: false });
    tracking.consentChanged();
    expect(Array.from(providerScripts(), (script) => (script as HTMLScriptElement).src)).toEqual([
      expect.stringContaining('googletagmanager.com'),
    ]);

    consent.save({ analytics: true, advertising: true });
    tracking.consentChanged();
    expect(Array.from(providerScripts(), (script) => (script as HTMLScriptElement).src)).toEqual([
      expect.stringContaining('googletagmanager.com'),
      expect.stringContaining('facebook.net'),
      expect.stringContaining('tiktok.com'),
    ]);

    const capiCalls = fetchMock.mock.calls.filter(([url]) => url === '/tracking/meta-capi');
    expect(capiCalls).toHaveLength(1);
    const capi = JSON.parse(capiCalls[0][1].body as string) as { event_name: string; event_id: string; path: string };
    const pixelQueue = (window as Window & { fbq?: { queue?: IArguments[] } }).fbq?.queue ?? [];
    const pageView = pixelQueue.find((args) => args[1] === 'PageView');
    expect(capi).toEqual({ event_name: 'PageView', event_id: pageView?.[3]?.eventID, path: '/' });

    consent.save({ analytics: false, advertising: false });
    tracking.consentChanged();
    expect(fetchMock.mock.calls.filter(([url]) => url === '/tracking/meta-capi')).toHaveLength(1);
  });
});
