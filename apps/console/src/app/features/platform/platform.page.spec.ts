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
  plans: [
    { id: 'START', name: 'Inicia', extendsCurrent: true, replacesCurrent: false, periods: [
      { months: 1, label: 'Mensual', expiresAt: '2027-02-01T00:00:00Z', totalCents: 2900 },
      { months: 3, label: 'Trimestral', expiresAt: '2027-04-01T00:00:00Z', totalCents: 8300 },
    ] },
    { id: 'GROW', name: 'Crece', extendsCurrent: false, replacesCurrent: true, periods: [
      { months: 1, label: 'Mensual', expiresAt: '2027-01-02T16:00:00Z', totalCents: 7900 },
      { months: 3, label: 'Trimestral', expiresAt: '2027-03-02T16:00:00Z', totalCents: 22500 },
    ] },
  ],
  trial: { planName: 'Inicia', days: 7, extendsCurrent: true, expiresAt: '2027-01-08T00:00:00Z' },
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

async function setup(tenant = detail) {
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
            : path.endsWith('/trial')
              ? { expiresAt: '2027-01-08T00:00:00Z' }
              : tenant,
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

  it('updates the reference price and confirms the selected plan and period', async () => {
    const { fixture, page, confirm, request } = await setup();
    const choose = (id: string, index: number) => {
      const select: HTMLSelectElement = fixture.nativeElement.querySelector(id);
      select.selectedIndex = index;
      select.dispatchEvent(new Event('change'));
      fixture.detectChanges();
    };
    choose('#activation-plan', 1);
    choose('#activation-months', 1);
    expect(fixture.nativeElement.querySelector('#activation-months option:checked').textContent)
      .toContain('Trimestral · 3 meses');
    expect(fixture.nativeElement.querySelector('#platform-activation').textContent)
      .toContain(page.money(22500, 'PEN'));
    page.activation.patchValue({ amount: '224.50', reference: 'BCP-123456', reason: 'Transferencia verificada' });
    await page.activate();
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({
      message: expect.stringContaining('Crece · 3 meses'),
    }));
    expect(confirm.mock.calls[0][0].message).toContain('Vencimiento previsto el 02/03/2027');
    expect(request).toHaveBeenCalledWith('tenants/tenant/activation', expect.objectContaining({
      planTier: 'GROW', months: 3, amountCents: 22450,
    }));
  });

  it('shows the free trial and submits no payment information', async () => {
    const { fixture, page, confirm, request } = await setup({ ...detail, planTrial: true });
    const select: HTMLSelectElement = fixture.nativeElement.querySelector('#activation-kind');
    select.value = 'trial';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#platform-activation').textContent)
      .toContain('Prueba gratuita por S/ 0');
    expect(fixture.nativeElement.querySelector('#activation-amount')).toBeNull();
    expect(fixture.nativeElement.querySelector('#activation-months')).toBeNull();
    page.activation.controls.reason.setValue('Solicitud de prueba');
    await page.activate();
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({
      message: expect.stringContaining('Inicia · 7 días. Prueba gratuita'),
    }));
    expect(request).toHaveBeenCalledWith('tenants/tenant/trial', {
      reason: 'Solicitud de prueba', expectedUpdatedAt: detail.updatedAt,
    });
    expect(request.mock.calls.some(([path]) => path.endsWith('/activation'))).toBe(false);
    expect(page.success()).toContain('Prueba habilitada por S/ 0.');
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
