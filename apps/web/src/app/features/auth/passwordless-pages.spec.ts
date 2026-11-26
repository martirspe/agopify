import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthApiService } from '../../core/auth/auth-api.service';
import { LoginPage } from './login.page';
import { RegisterPage } from './register.page';
import { suggestAuthEmail } from './email-suggestion';

afterEach(() => TestBed.resetTestingModule());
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
  it('suggests known email mistakes without silently changing the address', () => {
    expect(suggestAuthEmail('owner@gmial.com')).toBe('owner@gmail.com');
    expect(suggestAuthEmail('owner@mybusiness.pe')).toBeNull();
    expect(suggestAuthEmail('owner@gmail.com')).toBeNull();
  });
});
