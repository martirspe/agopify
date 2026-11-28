import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  DsButtonComponent,
  DsIconComponent,
  DsTurnstileComponent,
  DsLinkComponent,
} from '@agopify/ui';
import { AuthApiService } from '../../core/auth/auth-api.service';
import { authRedirect } from '../../core/auth/auth-redirect';
import { AuthShellComponent } from './auth-shell.component';
import { authErrorMessage, CHALLENGE_PENDING } from './auth-errors';
import { fieldError, focusFirstInvalid, passwordBytesValidator } from './auth-form';
import { AuthCodeEntryComponent } from './auth-code-entry.component';
import { AuthCodeCooldown } from './auth-code-cooldown';

type Mode = 'forgot' | 'reset' | 'verify' | 'google';
const COPY: Record<Mode, { title: string; lead: string; action: string }> = {
  forgot: {
    title: 'Recuperar contraseña',
    lead: 'Escribe el correo de tu cuenta para recibir las instrucciones.',
    action: 'Enviar enlace',
  },
  reset: {
    title: 'Crea una nueva contraseña',
    lead: 'Elige una contraseña que no uses en otros sitios. Se cerrarán tus sesiones abiertas.',
    action: 'Guardar contraseña',
  },
  verify: {
    title: 'Verificar correo',
    lead: 'Confirma que este correo te pertenece para proteger tu cuenta.',
    action: 'Confirmar mi correo',
  },
  google: {
    title: 'Preparando tu sesión',
    lead: 'Estamos comprobando tu acceso con Google.',
    action: 'Volver a intentar',
  },
};

@Component({
  selector: 'app-auth-action-page',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    AuthShellComponent,
    DsButtonComponent,
    DsLinkComponent,
    DsIconComponent,
    DsTurnstileComponent,
    AuthCodeEntryComponent,
  ],
  templateUrl: './auth-action.page.html',
  styleUrl: './auth-pages.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [AuthCodeCooldown],
})
export class AuthActionPage {
  private readonly auth = inject(AuthApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly widget = viewChild(DsTurnstileComponent);
  readonly mode: Mode = this.route.snapshot.data['authMode'] as Mode;
  readonly copy = COPY[this.mode];
  readonly busy = signal(false);
  readonly ready = signal(false);
  readonly success = signal<string | null>(null);
  readonly submittedEmail = signal('');
  readonly error = signal<string | null>(null);
  readonly invalidLink = signal(false);
  readonly showPassword = signal(false);
  readonly siteKey = signal<string | null>(null);
  readonly hasLink = signal(false);
  readonly verificationChallenge = signal('');
  readonly cooldown = inject(AuthCodeCooldown);
  readonly loginQuery = {
    redirect: authRedirect(this.route.snapshot.queryParamMap?.get('redirect') ?? null),
  };
  readonly viewTitle = computed(() => {
    if (this.invalidLink()) return 'Este enlace ya no está disponible';
    if (this.mode === 'google' && this.error()) return 'No pudimos completar el acceso';
    if (!this.success()) return this.copy.title;
    return this.mode === 'forgot'
      ? 'Revisa tu correo'
      : this.mode === 'reset'
        ? 'Contraseña actualizada'
        : 'Correo verificado';
  });
  readonly viewLead = computed(() =>
    this.success() || this.invalidLink() ? null : this.copy.lead,
  );
  readonly form = inject(FormBuilder).nonNullable.group({
    email: [''],
    password: [''],
    confirm: [''],
  });
  private token = '';

  constructor() {
    if (this.mode === 'forgot')
      this.form.controls.email.setValidators([
        Validators.required,
        Validators.email,
        Validators.maxLength(254),
      ]);
    if (this.mode === 'reset') {
      this.form.controls.password.setValidators([
        Validators.required,
        Validators.minLength(8),
        passwordBytesValidator,
      ]);
      this.form.controls.confirm.setValidators([Validators.required]);
    }
    afterNextRender(async () => {
      if (this.mode === 'reset' || this.mode === 'verify') {
        this.token = new URLSearchParams(location.hash.slice(1)).get('token') ?? '';
        history.replaceState(history.state, '', location.pathname);
        this.hasLink.set(/^[a-f0-9]{96}$/.test(this.token));
        this.invalidLink.set((this.mode === 'reset' || !!this.token) && !this.hasLink());
      }
      if (this.mode === 'forgot' || this.mode === 'reset')
        this.siteKey.set(await this.auth.turnstileSiteKey());
      this.ready.set(true);
      if (this.mode === 'google') await this.completeGoogle();
    });
  }

  field(name: 'email' | 'password' | 'confirm'): string | null {
    if (
      name === 'confirm' &&
      this.form.controls.confirm.touched &&
      this.form.controls.confirm.value !== this.form.controls.password.value
    )
      return 'Las contraseñas no coinciden.';
    return fieldError(this.form.controls[name], {
      required: 'Completa este campo.',
      email: 'Escribe un correo válido.',
      minlength: 'Usa al menos 8 caracteres.',
    });
  }

  async submit(): Promise<void> {
    if (this.busy() || !this.ready() || this.invalidLink()) return;
    this.form.markAllAsTouched();
    this.form.updateValueAndValidity();
    if (
      this.form.invalid ||
      (this.mode === 'reset' &&
        this.form.controls.confirm.value !== this.form.controls.password.value)
    ) {
      focusFirstInvalid(this.host);
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    const widget = this.widget();
    try {
      const challenge = widget ? await widget.waitForToken() : undefined;
      if (challenge === null) {
        this.error.set(CHALLENGE_PENDING);
        return;
      }
      const result =
        this.mode === 'forgot'
          ? await this.auth.requestReset(this.form.controls.email.value.trim(), challenge)
          : this.mode === 'reset'
            ? await this.auth.resetPassword(
                this.token,
                this.form.controls.password.value,
                challenge,
              )
            : await this.auth.verifyEmail(this.token);
      if (this.mode === 'forgot') {
        this.submittedEmail.set(this.form.controls.email.value.trim().toLowerCase());
        this.cooldown.start(60);
      }
      this.success.set(result.message);
      this.token = '';
      this.form.reset();
    } catch (error) {
      if (
        this.mode !== 'forgot' &&
        error instanceof HttpErrorResponse &&
        [400, 410].includes(error.status)
      )
        this.invalidLink.set(true);
      this.error.set(
        authErrorMessage(error) ??
          (this.mode === 'forgot'
            ? 'No pudimos enviar el enlace. Inténtalo de nuevo.'
            : 'No pudimos completar el cambio. Inténtalo de nuevo o solicita otro enlace.'),
      );
    } finally {
      widget?.reset();
      this.busy.set(false);
    }
  }

  async completeGoogle(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.auth.refreshSession(true);
      this.auth.notifyAccountChange();
      const target = authRedirect(sessionStorage.getItem('agopify.authReturn'));
      sessionStorage.removeItem('agopify.authReturn');
      await this.router.navigateByUrl(target, { replaceUrl: true });
    } catch {
      this.error.set('No pudimos completar tu sesión. Vuelve a iniciar sesión.');
    } finally {
      this.busy.set(false);
    }
  }

  async resendReset(): Promise<void> {
    if (this.busy() || this.cooldown.remaining() || !this.submittedEmail()) return;
    this.form.controls.email.setValue(this.submittedEmail());
    this.success.set(null);
    this.changeDetector.detectChanges();
    await this.submit();
  }

  async requestVerificationCode(): Promise<void> {
    if (this.busy() || this.cooldown.remaining()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      if (!(await this.auth.ensureSession())) {
        this.error.set('Inicia sesión para enviar un código de verificación a tu correo.');
        return;
      }
      const result = await this.auth.requestVerificationCode();
      this.verificationChallenge.set(result.challengeId);
      this.cooldown.start(result.resendAfter);
    } catch (error) {
      this.error.set(
        authErrorMessage(error) ?? 'No pudimos enviar el código. Inténtalo más tarde.',
      );
    } finally {
      this.busy.set(false);
    }
  }

  async verifyCode(code: string): Promise<void> {
    if (this.busy() || !this.verificationChallenge()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const result = await this.auth.verifyVerificationCode(this.verificationChallenge(), code);
      this.success.set(result.message);
    } catch (error) {
      this.error.set(
        authErrorMessage(error) ?? 'El código no es válido o venció. Solicita otro código.',
      );
    } finally {
      this.busy.set(false);
    }
  }

  goToProfile(): void {
    void this.router.navigateByUrl('/profile');
  }

  showVerificationCode(): void {
    this.token = '';
    this.hasLink.set(false);
    this.invalidLink.set(false);
    this.error.set(null);
  }
}
