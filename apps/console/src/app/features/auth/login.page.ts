import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { DsNotifyDirective, DsButtonComponent, DsIconComponent, DsTurnstileComponent } from '@agopify/ui';
import { PlatformApiService } from '../../core/api/platform-api.service';
import { AuthApiService } from '../../core/auth/auth-api.service';
import { authErrorMessage, CHALLENGE_PENDING } from './auth-errors';
import { fieldError, focusFirstInvalid } from './auth-form';
import { AuthShellComponent } from './auth-shell.component';
import { authRedirect } from '../../core/auth/auth-redirect';
import { AuthCodeEntryComponent } from './auth-code-entry.component';
import { AuthCodeCooldown } from './auth-code-cooldown';
import { readPendingRegistration } from './pending-registration';

@Component({
  selector: 'app-login-page',
  standalone: true,
  imports: [
    DsNotifyDirective,
    ReactiveFormsModule,
    RouterLink,
    DsButtonComponent,
    DsIconComponent,
    DsTurnstileComponent,
    AuthShellComponent,
    AuthCodeEntryComponent,
  ],
  templateUrl: './login.page.html',
  styleUrl: './auth-pages.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [AuthCodeCooldown],
})
export class LoginPage {
  private readonly fb = inject(FormBuilder);
  private readonly authApi = inject(AuthApiService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly injector = inject(Injector);
  readonly isPlatform = this.route.snapshot.data?.['authContext'] === 'platform';
  readonly authReady = signal(!this.isPlatform);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly turnstile = viewChild(DsTurnstileComponent);

  readonly errorMessage = signal<string | null>(null);
  readonly submitting = signal(false);
  readonly showPassword = signal(false);
  readonly turnstileSiteKey = signal<string | null>(null);
  readonly googleAvailable = signal(false);
  readonly phase = signal<'email' | 'code' | 'password'>(this.isPlatform ? 'password' : 'email');
  readonly sentEmail = signal('');
  readonly codeVersion = signal(0);
  readonly cooldown = inject(AuthCodeCooldown);
  private challengeId = '';

  readonly form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(8)]],
  });

  constructor() {
    afterNextRender(async () => {
      if (!this.isPlatform) {
        this.turnstileSiteKey.set(await this.authApi.turnstileSiteKey());
        return;
      }
      try {
        this.turnstileSiteKey.set(await this.injector.get(PlatformApiService).turnstileSiteKey());
        this.authReady.set(true);
      } catch {
        this.errorMessage.set('No pudimos preparar el acceso. Recarga la página.');
      }
    });
    afterNextRender(async () => {
      if (this.isPlatform) return;
      try {
        this.googleAvailable.set((await this.authApi.config()).google);
      } catch {
        /* Password access remains available. */
      }
      const result = this.route.snapshot.queryParamMap.get('google');
      if (result)
        this.errorMessage.set(
          result === 'link-required'
            ? 'Ya tienes una cuenta con este correo. Inicia sesión y vincula Google desde Mi perfil.'
            : 'No pudimos completar el acceso con Google. Inténtalo de nuevo.',
        );
    });
  }

  emailError(): string | null {
    return fieldError(this.form.controls.email, {
      required: 'Ingresa tu correo.',
      email: 'Ingresa un correo válido.',
    });
  }

  passwordError(): string | null {
    return fieldError(this.form.controls.password, {
      required: 'Ingresa tu contraseña.',
      minlength: 'Usa al menos 8 caracteres.',
    });
  }

  async submit(): Promise<void> {
    if (this.submitting() || !this.authReady()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      focusFirstInvalid(this.host);
      return;
    }

    this.submitting.set(true);
    this.errorMessage.set(null);

    const widget = this.turnstile();
    try {
      const token = widget ? await widget.waitForToken() : undefined;
      if (token === null) {
        this.errorMessage.set(CHALLENGE_PENDING);
        return;
      }
      if (this.isPlatform) {
        const value = this.form.getRawValue();
        await this.injector
          .get(PlatformApiService)
          .login(value.email.trim().toLowerCase(), value.password, token);
        this.form.controls.password.reset();
      } else {
        await this.authApi.login(this.form.getRawValue(), token);
      }
      await this.router.navigateByUrl(this.redirectTarget());
    } catch (error) {
      this.errorMessage.set(
        authErrorMessage(error) ??
          (error instanceof HttpErrorResponse && error.status === 401
            ? 'Correo o contraseña incorrectos.'
            : 'No pudimos iniciar sesión. Inténtalo de nuevo.'),
      );
    } finally {
      widget?.reset();
      this.submitting.set(false);
    }
  }

  changePhase(phase: 'email' | 'password'): void {
    if (this.isPlatform || this.submitting()) return;
    this.phase.set(phase);
    this.errorMessage.set(null);
    this.form.controls.password.reset();
  }

  async requestCode(): Promise<void> {
    if (this.isPlatform || this.submitting()) return;
    const email = this.form.controls.email;
    const value = email.value.trim().toLowerCase();
    email.setValue(value);
    email.markAsTouched();
    if (email.invalid) {
      focusFirstInvalid(this.host);
      return;
    }
    if (this.cooldown.remaining() && value === this.sentEmail()) return;
    this.submitting.set(true);
    this.errorMessage.set(null);
    const widget = this.turnstile();
    try {
      if (readPendingRegistration()?.registration.email === value) {
        await this.router.navigate(['/auth/register'], {
          queryParams: { redirect: this.redirectTarget() },
        });
        return;
      }

      const token = widget ? await widget.waitForToken() : undefined;
      if (token === null) {
        this.errorMessage.set(CHALLENGE_PENDING);
        return;
      }
      const result = await this.authApi.requestLoginCode(value, token);
      this.challengeId = result.challengeId;
      this.codeVersion.update((version) => version + 1);
      this.sentEmail.set(value);
      this.cooldown.start(result.resendAfter);
      this.phase.set('code');
    } catch (error) {
      this.errorMessage.set(
        authErrorMessage(error) ??
          'No pudimos enviar el código. Inténtalo de nuevo o usa tu contraseña.',
      );
    } finally {
      widget?.reset();
      this.submitting.set(false);
    }
  }

  async verifyCode(code: string): Promise<void> {
    if (this.isPlatform || this.submitting() || !this.challengeId) return;
    this.submitting.set(true);
    this.errorMessage.set(null);
    const widget = this.turnstile();
    try {
      const token = widget ? await widget.waitForToken() : undefined;
      if (token === null) {
        this.errorMessage.set(CHALLENGE_PENDING);
        return;
      }
      await this.authApi.verifyLoginCode(this.challengeId, code, token);
      this.challengeId = '';
      await this.router.navigateByUrl(this.redirectTarget());
    } catch (error) {
      this.errorMessage.set(
        authErrorMessage(error) ??
          'El código no es válido o venció. Revisa el último correo o solicita otro.',
      );
    } finally {
      widget?.reset();
      this.submitting.set(false);
    }
  }

  /** Allow only existing console paths when restoring a deep link. */
  redirectTarget(): string {
    return this.isPlatform
      ? '/platform/overview'
      : authRedirect(this.route.snapshot.queryParamMap.get('redirect'));
  }

  requestCooldown(): number {
    return this.form.controls.email.value.trim().toLowerCase() === this.sentEmail()
      ? this.cooldown.remaining()
      : 0;
  }

  async google(): Promise<void> {
    if (this.isPlatform || this.submitting()) return;
    this.submitting.set(true);
    this.errorMessage.set(null);
    const widget = this.turnstile();
    try {
      const token = widget ? await widget.waitForToken() : undefined;
      if (token === null) {
        this.errorMessage.set(CHALLENGE_PENDING);
        return;
      }
      sessionStorage.setItem('agopify.authReturn', this.redirectTarget());
      await this.authApi.googleStart({}, token);
    } catch (error) {
      this.errorMessage.set(
        authErrorMessage(error) ?? 'No pudimos conectar con Google. Inténtalo de nuevo.',
      );
    } finally {
      widget?.reset();
      this.submitting.set(false);
    }
  }
}
