import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthApiService } from '../../core/auth/auth-api.service';
import { AuthActionPage } from './auth-action.page';

afterEach(() => { TestBed.resetTestingModule(); history.replaceState({}, '', '/'); });

async function setup(mode: 'forgot' | 'reset' | 'verify', token = '') {
  history.replaceState({}, '', `/auth/${mode}#token=${token}`);
  const api = { turnstileSiteKey: vi.fn().mockResolvedValue(null), requestReset: vi.fn().mockResolvedValue({ message: 'Si corresponde, recibirás un enlace.' }), resetPassword: vi.fn().mockResolvedValue({ message: 'Contraseña actualizada.' }), verifyEmail: vi.fn().mockResolvedValue({ message: 'Correo confirmado.' }) };
  TestBed.configureTestingModule({ imports: [AuthActionPage], providers: [provideRouter([]), { provide: ActivatedRoute, useValue: { snapshot: { data: { authMode: mode } } } }, { provide: AuthApiService, useValue: api }] });
  const fixture = TestBed.createComponent(AuthActionPage); fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
  return { fixture, page: fixture.componentInstance, api };
}

describe('Account recovery interactions', () => {
  it('retains the recipient and enforces the resend countdown on the recovery success view', async () => {
    const { page, api } = await setup('forgot');
    page.form.controls.email.setValue('owner@example.test');
    await page.submit();
    expect(page.viewTitle()).toBe('Revisa tu correo');
    expect(page.submittedEmail()).toBe('owner@example.test');
    await page.resendReset(); expect(api.requestReset).toHaveBeenCalledTimes(1);
    page.cooldown.start(0); await page.resendReset();
    expect(api.requestReset).toHaveBeenCalledTimes(2);
    expect(api.requestReset).toHaveBeenLastCalledWith('owner@example.test', undefined);
  });
  it('requires matching passwords and removes the capability fragment from browser history', async () => {
    const { page, api } = await setup('reset', 'a'.repeat(96));
    expect(location.hash).toBe('');
    page.form.patchValue({ password: 'new-password-123', confirm: 'another-password' });
    await page.submit(); expect(api.resetPassword).not.toHaveBeenCalled();
    expect(page.field('confirm')).toBe('Las contraseñas no coinciden.');
    page.form.controls.confirm.setValue('new-password-123');
    await page.submit(); expect(api.resetPassword).toHaveBeenCalledWith('a'.repeat(96), 'new-password-123', undefined);
    expect(page.form.controls.password.value).toBe('');
  });
  it('never verifies automatically when an email link is opened', async () => {
    const { page, api } = await setup('verify', 'b'.repeat(96));
    expect(api.verifyEmail).not.toHaveBeenCalled();
    await page.submit(); expect(api.verifyEmail).toHaveBeenCalledTimes(1);
  });
  it('blocks malformed links and offers recovery without submitting them', async () => {
    const { page, api, fixture } = await setup('reset', 'invalid');
    expect(page.invalidLink()).toBe(true); await page.submit();
    expect(api.resetPassword).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('Solicitar otro enlace');
  });
  it('retains a recoverable error and prevents duplicate submissions', async () => {
    const { page, api } = await setup('forgot');
    let reject!: (error: Error) => void;
    api.requestReset.mockImplementation(() => new Promise((_resolve, rejectPromise) => { reject = rejectPromise; }));
    page.form.controls.email.setValue('test@example.test');
    const first = page.submit(); await page.submit(); expect(api.requestReset).toHaveBeenCalledTimes(1);
    reject(new Error('offline')); await first;
    expect(page.busy()).toBe(false); expect(page.error()).toBeTruthy();
    expect(page.form.controls.email.value).toBe('test@example.test');
  });
});
