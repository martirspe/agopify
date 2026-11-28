import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import type { ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';
import { afterEach, expect, it, vi } from 'vitest';
import { environment } from '../../environments/environment';
import { marketingRedirectGuard } from './marketing-redirect.guard';

afterEach(() => TestBed.resetTestingModule());
it('opens the commercial policy URL without transferring session tokens', () => {
  const assign = vi.fn();
  TestBed.configureTestingModule({ providers: [{ provide: DOCUMENT, useValue: { defaultView: { location: { assign } } } }] });
  const url = '/privacidad#derechos';
  const result = TestBed.runInInjectionContext(() => marketingRedirectGuard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot));
  expect(result).toBe(false);
  expect(assign).toHaveBeenCalledWith(environment.marketingUrl + url);
});
