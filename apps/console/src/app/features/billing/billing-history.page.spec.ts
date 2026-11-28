import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { AuthApiService } from '../../core/auth/auth-api.service';
import { BillingApiService, type BillingHistory } from '../../core/api/billing-api.service';
import { BillingHistoryPage } from './billing-history.page';
import { billingHistoryCsv } from './billing-history.csv';

const history: BillingHistory = { page: 1, pageSize: 25, total: 1, items: [{ id: 'payment-1', status: 'SUCCEEDED', amountCents: 15990, currency: 'PEN', description: 'Plan Crece', createdAt: '2026-11-01T18:00:00Z', simulated: false }] };
beforeEach(() => vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} })));
afterEach(() => { TestBed.resetTestingModule(); vi.unstubAllGlobals(); });

async function setup(manager = true, failed = false) {
  const params = new BehaviorSubject(convertToParamMap({}));
  const api = { getHistory: vi.fn().mockImplementation(() => failed ? Promise.reject(new Error('Offline')) : Promise.resolve(history)) };
  TestBed.configureTestingModule({ imports: [BillingHistoryPage], providers: [provideRouter([]),
    { provide: BillingApiService, useValue: api },
    { provide: AuthApiService, useValue: { isManager: () => manager } },
    { provide: ActivatedRoute, useValue: { queryParamMap: params, snapshot: { queryParams: {} } } },
  ] });
  const fixture = TestBed.createComponent(BillingHistoryPage);
  fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
  return { fixture, page: fixture.componentInstance, api, params };
}

describe('Billing history', () => {
  it('does not fetch billing data for team members without permission', async () => {
    const { api, fixture } = await setup(false);
    expect(api.getHistory).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('Acceso a facturación');
  });

  it('shows a recoverable failure and can retry', async () => {
    const { api, page, fixture } = await setup(true, true);
    expect(fixture.nativeElement.textContent).toContain('No pudimos cargar');
    api.getHistory.mockResolvedValue(history);
    await page.load(); fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Plan Crece');
    expect(page.error()).toBe(false);
  });

  it('loads deep-linked filters and resets pagination when the status changes', async () => {
    const { api, params, page } = await setup();
    params.next(convertToParamMap({ page: '2', status: 'FAILED' }));
    expect(api.getHistory).toHaveBeenLastCalledWith(2, 'FAILED');
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    page.navigate(1, 'SUCCEEDED');
    expect(navigate).toHaveBeenCalledWith([], expect.objectContaining({ queryParams: { page: null, status: 'SUCCEEDED' } }));
  });

  it('ignores late responses after changing filters', async () => {
    const { api, params, page } = await setup();
    let resolve!: (value: BillingHistory) => void;
    api.getHistory.mockImplementationOnce(() => new Promise<BillingHistory>(done => { resolve = done; }));
    const old = page.load();
    params.next(convertToParamMap({ status: 'FAILED' }));
    await Promise.resolve();
    resolve({ ...history, items: [] }); await old;
    expect(page.history()?.items).toHaveLength(1);
  });

  it('escapes CSV text, preserves cents and neutralizes spreadsheet formulas', () => {
    const csv = billingHistoryCsv([{ ...history.items[0], description: '=SUM(1,2)"' }]);
    expect(csv).toContain('159.90');
    expect(csv).toContain('"\'=SUM(1,2)"""');
    expect(csv).toContain('Pagado');
  });
});
