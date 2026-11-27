import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink, ActivatedRoute } from '@angular/router';
import { DsButtonComponent, DsIconComponent, DsTurnstileComponent } from '@agopify/ui';
import { AuthApiService } from '../../core/auth/auth-api.service';
import { authErrorMessage, CHALLENGE_PENDING } from './auth-errors';
import { LEGAL_LINKS } from '../legal/legal-identity';
import { type FieldMessages, TERMS_REQUIRED, fieldError, focusFirstInvalid } from './auth-form';
import { AuthShellComponent } from './auth-shell.component';
import { AuthCodeEntryComponent } from './auth-code-entry.component';
import { AuthCodeCooldown } from './auth-code-cooldown';
import { suggestAuthEmail } from './email-suggestion';
import { readPendingRegistration, savePendingRegistration, clearPendingRegistration } from './pending-registration';
import { authRedirect } from '../../core/auth/auth-redirect';

type RegisterField = 'fullName' | 'businessName' | 'email' | 'acceptTerms';

const FIELD_MESSAGES: Record<RegisterField, FieldMessages> = {
  fullName: { required: 'Ingresa tu nombre completo.', minlength: 'Ingresa tu nombre completo.' },
  businessName: {
    required: 'Ingresa el nombre de tu negocio.',
    minlength: 'El nombre del negocio debe tener al menos 2 caracteres.',
  },
  email: {
    required: 'Ingresa tu email.',
    email: 'Revisa el formato del email (ej. tu@negocio.com).',
  },
  acceptTerms: { required: TERMS_REQUIRED },
};

@Component({
  selector: 'app-register-page',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    RouterLink,
    DsButtonComponent,
    DsIconComponent,
    DsTurnstileComponent,
    AuthShellComponent,
    AuthCodeEntryComponent,
  ],
  templateUrl: './register.page.html',
  styleUrl: './auth-pages.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [AuthCodeCooldown],
})
export class RegisterPage {
  private readonly fb = inject(FormBuilder);
  private readonly authApi = inject(AuthApiService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly turnstile = viewChild(DsTurnstileComponent);

  readonly errorMessage = signal<string | null>(null);
  readonly submitting = signal(false);
  readonly turnstileSiteKey = signal<string | null>(null);
  readonly googleAvailable = signal(false);
  readonly phase = signal<'details' | 'code'>('details');
  readonly sentEmail = signal('');
  readonly codeVersion = signal(0);
  readonly cooldown = inject(AuthCodeCooldown);
  private challengeId = '';

  readonly form = this.fb.nonNullable.group({
    fullName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(120)]],
    businessName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(120)]],
    email: ['', [Validators.required, Validators.email]],
    acceptTerms: [false, Validators.requiredTrue],
  });
  readonly links = LEGAL_LINKS;

  constructor() {
    afterNextRender(() => {
      const pending = readPendingRegistration();
      if (!pending) return;
      this.form.patchValue(pending.registration);
      this.sentEmail.set(pending.registration.email);
      this.cooldown.start(Math.max(0, Math.ceil((pending.resendAt - Date.now()) / 1000)));
      if (pending.expiresAt > Date.now()) {
        this.challengeId = pending.challengeId;
        this.phase.set('code');
      } else {
        this.errorMessage.set('El código anterior venció. Tus datos están listos para solicitar uno nuevo.');
      }
    });
    afterNextRender(async () => this.turnstileSiteKey.set(await this.authApi.turnstileSiteKey()));
    afterNextRender(async () => {
      try {
        this.googleAvailable.set((await this.authApi.config()).google);
      } catch {
        /* Email registration remains available. */
      }
      if (this.route.snapshot.queryParamMap.get('google') === 'signup')
        this.errorMessage.set(
          'Completa tu nombre y negocio, acepta los términos y elige Continuar con Google.',
        );
    });
  }

  error(field: RegisterField): string | null {
    return fieldError(this.form.controls[field], FIELD_MESSAGES[field]);
  }

  async submit(): Promise<void> {
    if (this.submitting()) return;
    this.form.patchValue({
      fullName: this.form.controls.fullName.value.trim(),
      businessName: this.form.controls.businessName.value.trim(),
      email: this.form.controls.email.value.trim().toLowerCase(),
    });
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
      const result = await this.authApi.requestRegisterCode(this.form.getRawValue(), token);
      this.challengeId = result.challengeId;
      this.codeVersion.update((version) => version + 1);
      this.sentEmail.set(this.form.controls.email.value.trim().toLowerCase());
      this.cooldown.start(result.resendAfter);
      this.phase.set('code');
      savePendingRegistration({
        registration: this.form.getRawValue(),
        challengeId: result.challengeId,
        resendAt: Date.now() + result.resendAfter * 1000,
        expiresAt: Date.now() + result.expiresIn * 1000,
        discardAt: Date.now() + 24 * 60 * 60 * 1000,
      });
    } catch (error) {
      this.errorMessage.set(
        authErrorMessage(error) ??
          'No pudimos enviar el código. Revisa tus datos e inténtalo de nuevo.',
      );
    } finally {
      widget?.reset();
      this.submitting.set(false);
    }
  }

  async google(): Promise<void> {
    if (this.submitting()) return;
    const controls = [
      this.form.controls.fullName,
      this.form.controls.businessName,
      this.form.controls.acceptTerms,
    ];
    controls.forEach((control) => control.markAsTouched());
    if (controls.some((control) => control.invalid)) {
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
      const { fullName, businessName, acceptTerms } = this.form.getRawValue();
      sessionStorage.setItem('agopify.authReturn', this.nextTarget());
      await this.authApi.googleStart({ fullName, businessName, acceptTerms }, token);
    } catch (error) {
      this.errorMessage.set(
        authErrorMessage(error) ?? 'No pudimos continuar con Google. Inténtalo de nuevo.',
      );
    } finally {
      widget?.reset();
      this.submitting.set(false);
    }
  }

  emailSuggestion(): string | null {
    return suggestAuthEmail(this.form.controls.email.value);
  }
  applyEmailSuggestion(value: string): void {
    this.form.controls.email.setValue(value);
  }

  editDetails(): void {
    if (!this.submitting()) {
      this.phase.set('details');
      this.errorMessage.set(null);
    }
  }

  async resendCode(): Promise<void> {
    if (!this.cooldown.remaining()) await this.submit();
  }

  nextTarget(): string {
    const target = this.route.snapshot.queryParamMap.get('redirect');
    return target ? authRedirect(target) : '/get-started';
  }

  requestCooldown(): number {
    return this.form.controls.email.value.trim().toLowerCase() === this.sentEmail() ? this.cooldown.remaining() : 0;
  }

  async verifyCode(code: string): Promise<void> {
    if (this.submitting() || !this.challengeId) return;
    this.submitting.set(true);
    this.errorMessage.set(null);
    const widget = this.turnstile();
    try {
      const token = widget ? await widget.waitForToken() : undefined;
      if (token === null) {
        this.errorMessage.set(CHALLENGE_PENDING);
        return;
      }
      await this.authApi.verifyRegisterCode(this.challengeId, code, token);
      this.challengeId = '';
      clearPendingRegistration();
      await this.router.navigateByUrl(this.nextTarget());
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
}
