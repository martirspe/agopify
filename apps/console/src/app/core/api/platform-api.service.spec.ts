import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PlatformApiService } from './platform-api.service';
import { environment } from '../../../environments/environment';

describe('Independent platform session', () => {
  let api: PlatformApiService;
  let http: HttpTestingController;
  const base = `${environment.apiBaseUrl}/platform`;
  const user = {
    id: 'operator',
    email: 'fixture@example.test',
    platformRole: 'ADMIN',
    permissions: ['tenants.read'],
  };
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(PlatformApiService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    try {
      http.verify();
    } finally {
      TestBed.resetTestingModule();
    }
  });

  it('restores through the platform cookie and shares concurrent refreshes', async () => {
    const first = api.request('tenants');
    const second = api.request('overview');
    const refresh = http.expectOne(`${base}/auth/refresh`);
    expect(refresh.request.withCredentials).toBe(true);
    expect(refresh.request.body).toEqual({});
    refresh.flush({ accessToken: 'platform-token', user });
    await api.restore();
    await new Promise((resolve) => setTimeout(resolve, 0));
    for (const path of ['tenants', 'overview']) {
      const request = http.expectOne(`${base}/${path}`);
      expect(request.request.headers.get('Authorization')).toBe('Bearer platform-token');
      request.flush({});
    }
    await Promise.all([first, second]);
    expect(api.can('billing.grant')).toBe(false);
    expect(api.can('tenants.read')).toBe(true);
  });

  it('clears local access only after the server revokes logout', async () => {
    const login = api.login('fixture@example.test', 'fixture-password');
    http.expectOne(`${base}/auth/login`).flush({ accessToken: 'platform-token', user });
    await login;
    const logout = api.logout();
    expect(api.user()).not.toBeNull();
    http.expectOne(`${base}/auth/logout`).flush({ success: true });
    await logout;
    expect(api.user()).toBeNull();
  });
});
