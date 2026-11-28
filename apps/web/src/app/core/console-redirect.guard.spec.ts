import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import type { ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';
import { afterEach, expect, it, vi } from 'vitest';
import { environment } from '../../environments/environment';
import { consoleRedirectGuard } from './console-redirect.guard';

afterEach(() => TestBed.resetTestingModule());
it('moves a legacy private URL to the console while preserving its one-time query and fragment', () => {
  const assign = vi.fn();
  TestBed.configureTestingModule({ providers: [{ provide: DOCUMENT, useValue: { defaultView: { location: { assign } } } }] });
  const url = '/auth/verify-email?token=fixture-only#confirmar';
  const result = TestBed.runInInjectionContext(() => consoleRedirectGuard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot));
  expect(result).toBe(false);
  expect(assign).toHaveBeenCalledWith(environment.consoleUrl + url);
});
