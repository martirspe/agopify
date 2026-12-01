import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DsConfirmService } from '@agopify/ui';
import { PlatformApiService } from '../../core/api/platform-api.service';
import { PlatformPage } from './platform.page';

const detail = {
  id: 'tenant',
  name: 'Negocio de prueba',
  slug: 'fixture',
  planTier: 'START',
  planTrial: false,
  planExpiresAt: '2027-01-01T00:00:00Z',
  suspendedAt: null,
  updatedAt: '2026-11-28T00:00:00Z',
  channels: [],
  usage: {
    conversationsUsed: 0,
    conversationQuota: 50,
    productsUsed: 0,
    productQuota: 25,
    seatsUsed: 1,
    seatQuota: 1,
  },
  plans: [{ id: 'START', name: 'Inicia', priceCents: 4900 }],
  periods: [{ months: 1 }],
};
beforeEach(() =>
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener() {},
    removeEventListener() {},
  })),
);
afterEach(() => {
  TestBed.resetTestingModule();
  vi.unstubAllGlobals();
});

async function setup() {
  const request = vi
    .fn()
    .mockImplementation((path: string) =>
      Promise.resolve(
        path.endsWith('/members')
          ? [{ role: 'OWNER', user: { id: 'member', email: 'member@example.test', fullName: 'Member', passwordLoginEnabled: false } }]
          : path.endsWith('/recovery') ? { message: 'Enlace enviado.' } : path.includes('/payments')
          ? { items: [], total: 0 }
          : path.endsWith('/activation')
            ? { duplicate: false }
            : detail,
      ),
    );
  const confirm = vi.fn().mockResolvedValue(true);
  TestBed.configureTestingModule({
    imports: [PlatformPage],
    providers: [
      provideRouter([]),
      { provide: PlatformApiService, useValue: { request, can: () => true } },
      { provide: DsConfirmService, useValue: { confirm } },
      {
        provide: ActivatedRoute,
        useValue: {
          paramMap: new BehaviorSubject(convertToParamMap({ id: 'tenant' })),
          queryParamMap: new BehaviorSubject(convertToParamMap({})),
          snapshot: { data: { section: 'tenants' }, paramMap: convertToParamMap({ id: 'tenant' }) },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(PlatformPage);
  fixture.detectChanges();
  await fixture.whenStable();
  await vi.waitFor(() => expect(fixture.componentInstance.loading()).toBe(false));
  fixture.detectChanges();
  return { fixture, page: fixture.componentInstance, request, confirm };
}

describe('Platform activation review', () => {
  it('sends recovery only for the selected tenant member after review without sending a password', async () => {
    const { page, request, confirm } = await setup();
    page.recovery.patchValue({ userId: 'member', reason: 'Solicitud del cliente' });
    await page.sendRecovery();
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ confirmLabel: 'Enviar enlace' }));
    expect(request).toHaveBeenCalledWith('tenants/tenant/members/member/recovery', { reason: 'Solicitud del cliente' });
    expect(page.success()).toBe('Enlace enviado.');
    expect(page.recovery.dirty).toBe(false);
  });
  it('preserves the recovery request when cancelled and rejects an unknown member', async () => {
    const { page, request, confirm } = await setup();
    page.recovery.patchValue({ userId: 'member', reason: 'Solicitud del cliente' });
    confirm.mockResolvedValue(false);
    await page.sendRecovery();
    expect(request.mock.calls.some(([path]) => path.endsWith('/recovery'))).toBe(false);
    expect(page.recovery.controls.userId.value).toBe('member');
    page.recovery.controls.userId.setValue('foreign-member');
    confirm.mockClear();
    await page.sendRecovery();
    expect(confirm).not.toHaveBeenCalled();
  });
  it('requires valid payment details before asking for confirmation', async () => {
    const { page, request, confirm } = await setup();
    await page.activate();
    expect(confirm).not.toHaveBeenCalled();
    expect(request.mock.calls.some(([path]) => path.endsWith('/activation'))).toBe(false);
  });

  it('converts the received amount to integer cents and sends the reviewed subscription version', async () => {
    const { page, request, confirm } = await setup();
    page.activation.patchValue({
      amount: '49.90',
      reference: 'BCP-123456',
      reason: 'Transferencia verificada',
      paidAt: '2026-11-27',
    });
    await page.activate();
    expect(confirm).toHaveBeenCalledOnce();
    expect(request).toHaveBeenCalledWith(
      'tenants/tenant/activation',
      expect.objectContaining({
        amountCents: 4990,
        expectedUpdatedAt: detail.updatedAt,
        paidAt: '2026-11-27T00:00:00-05:00',
      }),
    );
    expect(page.success()).toContain('Plan habilitado');
  });

  it('preserves the form when the operator cancels the review', async () => {
    const { page, request, confirm } = await setup();
    confirm.mockResolvedValue(false);
    page.activation.patchValue({
      amount: '49.90',
      reference: 'BCP-123456',
      reason: 'Transferencia verificada',
    });
    await page.activate();
    expect(page.activation.controls.reference.value).toBe('BCP-123456');
    expect(request.mock.calls.some(([path]) => path.endsWith('/activation'))).toBe(false);
  });
});
