import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthApiService } from './auth-api.service';
import { authInterceptor } from './auth.interceptor';
import { environment } from '../../../environments/environment';

describe('Browser auth persistence and rotation', () => {
  let auth: AuthApiService;
  let http: HttpTestingController;
  const response = { accessToken: 'test-access-token', tenantId: 'tenant-1', user: { id: 'user-1', email: 'test@example.test', role: 'OWNER' } };
  beforeEach(() => {
    vi.stubGlobal('BroadcastChannel', class { onmessage: unknown; postMessage() {} close() {} });
    const values = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value), removeItem: (key: string) => values.delete(key), clear: () => values.clear() });
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(), { provide: Router, useValue: { navigateByUrl: vi.fn() } }] });
    auth = TestBed.inject(AuthApiService); http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => { http?.verify(); TestBed.resetTestingModule(); localStorage.clear(); vi.unstubAllGlobals(); });

  it('stores access only in memory and requests an HttpOnly browser session', async () => {
    const pending = auth.login({ email: 'test@example.test', password: 'example-password' });
    const request = http.expectOne(`${environment.apiBaseUrl}/auth/login`);
    expect(request.request.withCredentials).toBe(true);
    expect(request.request.headers.get('X-Requested-With')).toBe('AgopifyConsole');
    expect(request.request.headers.has('Authorization')).toBe(false);
    request.flush(response); await pending;
    expect(auth.getAccessToken()).toBe(response.accessToken);
    expect(localStorage.getItem('agopify.accessToken')).toBeNull();
    expect(localStorage.getItem('agopify.refreshToken')).toBeNull();
  });

  it('shares concurrent renewals and removes legacy tokens after migration', async () => {
    localStorage.setItem('agopify.refreshToken', 'legacy-token');
    localStorage.setItem('agopify.accessToken', 'legacy-access');
    const first = auth.refreshSession(); const second = auth.refreshSession();
    const request = http.expectOne(`${environment.apiBaseUrl}/auth/refresh`);
    expect(request.request.body).toEqual({ refreshToken: 'legacy-token' });
    request.flush(response); await Promise.all([first, second]);
    expect(localStorage.getItem('agopify.refreshToken')).toBeNull();
    expect(localStorage.getItem('agopify.accessToken')).toBeNull();
  });

  it('never resurrects local authentication after logout wins a pending refresh', async () => {
    const refresh = auth.refreshSession().catch(() => undefined);
    const rotating = http.expectOne(`${environment.apiBaseUrl}/auth/refresh`);
    const logout = auth.logout();
    http.expectOne(`${environment.apiBaseUrl}/auth/logout`).flush(null);
    rotating.flush(response);
    await Promise.all([refresh, logout]);
    expect(auth.isAuthenticated()).toBe(false);
    expect(auth.getAccessToken()).toBeNull();
  });

  it('bounds session restoration when the server stalls and allows another attempt', async () => {
    vi.useFakeTimers();
    try {
      const restoring = auth.ensureSession();
      const stalled = http.expectOne(`${environment.apiBaseUrl}/auth/refresh`);
      await vi.advanceTimersByTimeAsync(12_000);
      expect(await restoring).toBe(false);
      expect(stalled.cancelled).toBe(true);
      expect(localStorage.getItem('agopify.signedOut')).toBeNull();

      const retry = auth.ensureSession();
      http.expectOne(`${environment.apiBaseUrl}/auth/refresh`).flush(response);
      expect(await retry).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('releases a queued refresh when another tab holds the lock past the deadline', async () => {
    vi.useFakeTimers();
    try {
      vi.stubGlobal('navigator', {
        locks: {
          request: (_name: string, { signal }: { signal: AbortSignal }) =>
            new Promise((_resolve, reject) => {
              signal.addEventListener('abort', () => reject(signal.reason), { once: true });
            }),
        },
      });
      const restoring = auth.ensureSession();
      await vi.advanceTimersByTimeAsync(12_000);
      expect(await restoring).toBe(false);
      http.expectNone(`${environment.apiBaseUrl}/auth/refresh`);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps an offline logout from silently restoring the cookie session on reload', async () => {
    const logout = auth.logout();
    http.expectOne(`${environment.apiBaseUrl}/auth/logout`).error(new ProgressEvent('offline'));
    await logout;
    expect(await auth.ensureSession()).toBe(false);
    expect(localStorage.getItem('agopify.signedOut')).toBe('1');
    http.expectNone(`${environment.apiBaseUrl}/auth/refresh`);
  });
});
