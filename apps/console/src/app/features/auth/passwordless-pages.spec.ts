import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DsToastService } from '@agopify/ui';
import { AuthApiService } from '../../core/auth/auth-api.service';
import { LoginPage } from './login.page';
import { RegisterPage } from './register.page';
import { readPendingRegistration, savePendingRegistration, clearPendingRegistration } from './pending-registration';
import { suggestAuthEmail } from './email-suggestion';

afterEach(() => { TestBed.resetTestingModule(); clearPendingRegistration(); });
async function setup<T extends typeof LoginPage | typeof RegisterPage>(component: T) {
  const challenge = { challengeId: 'a'.repeat(96), expiresIn: 600, resendAfter: 60, message: 'Revisa tu correo.' };
  const auth = {
    config: vi.fn().mockResolvedValue({ google: false, email: true }), turnstileSiteKey: vi.fn().mockResolvedValue(null),
    requestLoginCode: vi.fn().mockResolvedValue(challenge), verifyLoginCode: vi.fn().mockResolvedValue(undefined),
    requestRegisterCode: vi.fn().mockResolvedValue(challenge), verifyRegisterCode: vi.fn().mockResolvedValue(undefined),
    login: vi.fn().mockResolvedValue(undefined),
  };
  TestBed.configureTestingModule({ imports: [component], providers: [provideRouter([]), { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({ redirect: '/orders?status=PAID' }) } } }, { provide: AuthApiService, useValue: auth }] });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  const fixture = TestBed.createComponent(component as typeof LoginPage);
  fixture.detectChanges(); await fixture.whenStable(); fixture.detectChanges();
  return { fixture, auth, navigate };
}

describe('Passwordless entry pages', () => {
  it('defaults to email code and keeps password as an explicit alternative', async () => {
    const { fixture } = await setup(LoginPage); const page = fixture.componentInstance;
    expect(page.phase()).toBe('email');
    expect(fixture.nativeElement.querySelector('#login-password')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Enviar código de acceso');
    const card = fixture.nativeElement.querySelector('.auth-card');
    expect(fixture.nativeElement.querySelector('.auth-card ds-appearance')).toBeNull();
    expect(fixture.nativeElement.querySelector('.auth-shell__header ds-appearance button')).not.toBeNull();
    expect(card.querySelector('.auth-card__actions a')?.textContent.trim()).toBe('Regístrate');
    page.changePhase('password'); fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#login-password')).not.toBeNull();
  });
  it('requests a code without requiring a password and preserves the destination after proof', async () => {
    const { fixture, auth, navigate } = await setup(LoginPage); const page = fixture.componentInstance;
    page.form.controls.email.setValue('test@example.test');
    await page.requestCode(); fixture.detectChanges();
    expect(auth.requestLoginCode).toHaveBeenCalledWith('test@example.test', undefined);
    expect(page.phase()).toBe('code'); expect(page.cooldown.remaining()).toBe(60);
    expect(navigate).not.toHaveBeenCalled();
    await page.verifyCode('123456');
    expect(auth.verifyLoginCode).toHaveBeenCalledWith('a'.repeat(96), '123456', undefined);
    expect(navigate).toHaveBeenCalledWith('/orders?status=PAID');
  });
  it('reports a connection failure through the shared notification', async () => {
    const { fixture, auth } = await setup(LoginPage);
    const page = fixture.componentInstance;
    auth.requestLoginCode.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    page.form.controls.email.setValue('test@example.test');

    await page.requestCode();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(TestBed.inject(DsToastService).toasts()).toEqual([
      expect.objectContaining({ tone: 'error', message: expect.stringContaining('No pudimos conectar con Agopify') }),
    ]);
    expect(fixture.nativeElement.querySelector('ds-banner')).toBeNull();
  });
  it('resumes registration only for the matching email and preserves the destination', async () => {
    savePendingRegistration({
      registration: { fullName: 'Test Owner', businessName: 'Test Business', email: 'owner@example.test', acceptTerms: true },
      challengeId: 'b'.repeat(96),
      resendAt: Date.now(),
      expiresAt: Date.now() + 600000,
      discardAt: Date.now() + 86400000,
    });
    const { fixture, auth } = await setup(LoginPage);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const page = fixture.componentInstance;
    expect(fixture.nativeElement.textContent).not.toContain('Retomar registro');
    page.form.controls.email.setValue('another@example.test');
    await page.requestCode();
    expect(navigate).not.toHaveBeenCalled();
    expect(auth.requestLoginCode).toHaveBeenCalledWith('another@example.test', undefined);

    page.changePhase('email');
    page.form.controls.email.setValue(' Owner@Example.test ');
    await page.requestCode();
    expect(navigate).toHaveBeenCalledWith(['/auth/register'], {
      queryParams: { redirect: '/orders?status=PAID' },
    });
    expect(auth.requestLoginCode).toHaveBeenCalledTimes(1);
  });
  it('creates no account session until the signup code has been verified', async () => {
    const { fixture, auth, navigate } = await setup(RegisterPage); const page = fixture.componentInstance as unknown as RegisterPage;
    expect(fixture.nativeElement.querySelector('input[type="password"]')).toBeNull();
    page.form.setValue({ fullName: 'Test Owner', businessName: 'Test Business', email: 'owner@example.test', acceptTerms: true });
    await page.submit(); fixture.detectChanges();
    expect(page.phase()).toBe('code'); expect(navigate).not.toHaveBeenCalled();
    expect(auth.requestRegisterCode).toHaveBeenCalledWith(expect.not.objectContaining({ password: expect.anything() }), undefined);
    await page.resendCode(); expect(auth.requestRegisterCode).toHaveBeenCalledTimes(1);
    await page.verifyCode('123456');
    expect(navigate).toHaveBeenCalledWith('/orders?status=PAID');
  });
  it('resumes verification after navigation and clears the draft only after successful proof', async () => {
    const registration = { fullName: 'Test Owner', businessName: 'Test Business', email: 'owner@example.test', acceptTerms: true };
    savePendingRegistration({ registration, challengeId: 'b'.repeat(96), resendAt: Date.now() + 30000, expiresAt: Date.now() + 600000, discardAt: Date.now() + 86400000 });
    const { fixture, auth } = await setup(RegisterPage);
    const page = fixture.componentInstance as unknown as RegisterPage;
    expect(page.phase()).toBe('code');
    expect(page.form.getRawValue()).toEqual(registration);
    expect(auth.requestRegisterCode).not.toHaveBeenCalled();
    await page.verifyCode('123456');
    expect(auth.verifyRegisterCode).toHaveBeenCalledWith('b'.repeat(96), '123456', undefined);
    expect(readPendingRegistration()).toBeNull();
  });
  it('keeps the registration form when code delivery fails', async () => {
    const { fixture, auth, navigate } = await setup(RegisterPage);
    const page = fixture.componentInstance as unknown as RegisterPage;
    page.form.setValue({ fullName: 'Test Owner', businessName: 'Test Business', email: 'owner@example.test', acceptTerms: true });
    auth.requestRegisterCode.mockRejectedValueOnce(new Error('Delivery failed'));
    await page.submit();
    expect(page.phase()).toBe('details');
    expect(page.errorMessage()).toContain('No pudimos enviar');
    expect(page.form.controls.email.value).toBe('owner@example.test');
    expect(navigate).not.toHaveBeenCalled();
  });
  it('suggests known email mistakes without silently changing the address', () => {
    expect(suggestAuthEmail('owner@gmial.com')).toBe('owner@gmail.com');
    expect(suggestAuthEmail('owner@mybusiness.pe')).toBeNull();
    expect(suggestAuthEmail('owner@gmail.com')).toBeNull();
  });
});
