import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthApiService } from '../../core/auth/auth-api.service';
import { PlatformApiService } from '../../core/api/platform-api.service';
import { LoginPage } from './login.page';

afterEach(() => TestBed.resetTestingModule());

async function setup() {
  const platform = {
    turnstileSiteKey: vi.fn().mockResolvedValue(null),
    login: vi.fn().mockResolvedValue(undefined),
  };
  const business = {
    config: vi.fn(),
    turnstileSiteKey: vi.fn(),
    login: vi.fn(),
    requestLoginCode: vi.fn(),
    googleStart: vi.fn(),
  };
  TestBed.configureTestingModule({
    imports: [LoginPage],
    providers: [
      provideRouter([]),
      { provide: PlatformApiService, useValue: platform },
      { provide: AuthApiService, useValue: business },
      {
        provide: ActivatedRoute,
        useValue: {
          snapshot: {
            data: { authContext: 'platform' },
            queryParamMap: convertToParamMap({ redirect: '/orders' }),
          },
        },
      },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  const fixture = TestBed.createComponent(LoginPage);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, page: fixture.componentInstance, platform, business, navigate };
}

describe('Shared auth module in platform context', () => {
  it('renders the existing auth shell and password form, without unsupported business flows', async () => {
    const { fixture, page, platform, business } = await setup();
    expect(fixture.nativeElement.querySelector('app-auth-shell .auth-card')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.auth-input #login-password')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('a[href="/auth/register"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('a[href="/auth/forgot-password"]')).toBeNull();
    expect(platform.turnstileSiteKey).toHaveBeenCalledOnce();
    expect(business.config).not.toHaveBeenCalled();
    await page.requestCode();
    await page.google();
    page.changePhase('email');
    expect(page.phase()).toBe('password');
    expect(business.requestLoginCode).not.toHaveBeenCalled();
    expect(business.googleStart).not.toHaveBeenCalled();
  });

  it('authenticates only the platform session and ignores business redirect input', async () => {
    const { page, platform, business, navigate } = await setup();
    page.form.setValue({ email: 'ADMIN@example.test', password: 'fixture-password-123' });
    await page.submit();
    expect(platform.login).toHaveBeenCalledWith(
      'admin@example.test',
      'fixture-password-123',
      undefined,
    );
    expect(business.login).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith('/platform/overview');
    expect(page.form.controls.password.value).toBe('');
  });

  it('retains the same validation and recoverable credential error as business auth', async () => {
    const { page, platform, navigate } = await setup();
    await page.submit();
    expect(page.emailError()).not.toBeNull();
    expect(page.passwordError()).not.toBeNull();
    expect(platform.login).not.toHaveBeenCalled();
    page.form.setValue({ email: 'operator@example.test', password: 'fixture-password-123' });
    platform.login.mockRejectedValue(new HttpErrorResponse({ status: 401 }));
    await page.submit();
    expect(page.errorMessage()).toBe('Correo o contraseña incorrectos.');
    expect(page.submitting()).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
  });
});
