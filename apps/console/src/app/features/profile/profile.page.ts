import {
  afterNextRender, ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, computed, inject, signal, viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  DsNotifyDirective,
  DsLinkComponent,
  DsBannerComponent, DsButtonComponent, DsConfirmService, DsEmptyStateComponent, DsFormSectionComponent,
  DsIconComponent, DsPageFrameComponent, DsPageHeaderComponent, DsSaveBarComponent,
} from '@agopify/ui';
import { AccountApiService, type AccountSession } from '../../core/api/account-api.service';
import { messageFrom } from '../../core/api/api-error';
import { AuthApiService, type MembershipRole } from '../../core/auth/auth-api.service';
import { initialsOf, passwordStrength } from './profile-utils';
import { accountPasswordMaxLengthValidator, accountPasswordValidator } from '../auth/auth-form';

type Notice = { tone: 'success' | 'danger'; text: string };
type PasswordField = 'current' | 'next' | 'confirm';

const ROLES: Record<MembershipRole, { label: string; description: string }> = {
  OWNER: { label: 'Dueño', description: 'Creaste este negocio y tienes acceso a todo: plan, cobros, equipo y ajustes.' },
  ADMIN: { label: 'Administrador', description: 'Atiendes mensajes y pedidos, y además gestionas la cuenta del negocio.' },
  AGENT: { label: 'Asesor', description: 'Atiendes mensajes y pedidos de tus clientes.' },
};

const MONTH_YEAR = new Intl.DateTimeFormat('es-PE', { month: 'long', year: 'numeric' });
const SESSION_DATE = new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium', timeStyle: 'short' });

const PASSWORD_FIELDS = [
  { control: 'currentPassword', visibility: 'current', label: 'Contraseña actual', autocomplete: 'current-password' },
  { control: 'newPassword', visibility: 'next', label: 'Nueva contraseña', autocomplete: 'new-password' },
  { control: 'confirmPassword', visibility: 'confirm', label: 'Confirmar nueva contraseña', autocomplete: 'new-password' },
] as const;

@Component({
  selector: 'app-profile-page',
  standalone: true,
  imports: [
    DsNotifyDirective,
    DsLinkComponent,
    ReactiveFormsModule, RouterLink, DsBannerComponent, DsButtonComponent, DsIconComponent, DsFormSectionComponent,
    DsPageFrameComponent, DsPageHeaderComponent, DsSaveBarComponent, DsEmptyStateComponent,
  ],
  templateUrl: './profile.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfilePage {
  readonly securityPage = inject(ActivatedRoute).snapshot.data['security'] === true;
  private readonly account = inject(AccountApiService);
  readonly challengeId = signal('');
  readonly code = signal('');
  readonly requestingCode = signal(false);
  readonly resendSeconds = signal(0);
  private cooldown?: ReturnType<typeof setInterval>;
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly codeInput = viewChild<ElementRef<HTMLInputElement>>('passwordCode');
  private readonly nameEditor = viewChild<ElementRef<HTMLFormElement>>('nameEditor');
  private readonly auth = inject(AuthApiService);
  private readonly fb = inject(FormBuilder);
  private readonly confirmDialog = inject(DsConfirmService);

  readonly profile = this.account.profile;
  private readonly sessions = signal<AccountSession[]>([]);
  readonly orderedSessions = computed(() =>
    [...this.sessions()].sort((a, b) => Number(b.current) - Number(a.current)),
  );
  readonly passwordFields = PASSWORD_FIELDS;
  readonly securityNotice = signal<Notice | null>(null);
  readonly securityBusy = signal(false);
  readonly googleAvailable = signal(false);
  readonly emailAvailable = signal(false);
  readonly loading = signal(true);
  readonly loadError = signal(false);
  readonly savingName = signal(false);
  readonly savingPassword = signal(false);
  readonly revoking = signal(false);
  readonly loggingOut = signal(false);
  readonly refreshingSessions = signal(false);
  readonly sessionsStale = signal(false);
  readonly busy = computed(() => this.loading() || this.savingName() || this.savingPassword() || this.revoking() || this.loggingOut() || this.refreshingSessions() || this.securityBusy() || this.requestingCode());
  private loadInFlight = false;
  readonly nameNotice = signal<Notice | null>(null);
  readonly passwordNotice = signal<Notice | null>(null);
  readonly sessionNotice = signal<Notice | null>(null);
  readonly visible = signal<Record<PasswordField, boolean>>({ current: false, next: false, confirm: false });
  readonly isManager = this.auth.isManager();

  readonly nameForm = this.fb.nonNullable.group({
    fullName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(120)]],
  });
  private readonly nameValues = toSignal(this.nameForm.valueChanges, { initialValue: this.nameForm.getRawValue() });

  readonly passwordForm = this.fb.nonNullable.group({
    currentPassword: ['', [Validators.required, accountPasswordMaxLengthValidator]],
    newPassword: ['', [Validators.required, accountPasswordValidator]],
    confirmPassword: ['', [Validators.required]],
  });

  private readonly passwords = toSignal(this.passwordForm.valueChanges, {
    initialValue: this.passwordForm.getRawValue(),
  });

  readonly strength = computed(() => passwordStrength(this.passwords().newPassword ?? ''));
  readonly mismatch = computed(() => {
    const { newPassword, confirmPassword } = this.passwords();
    return !!confirmPassword && confirmPassword !== newPassword;
  });
  readonly initials = computed(() => {
    const profile = this.profile();
    return profile ? initialsOf(profile.fullName, profile.email) : '';
  });
  readonly role = computed(() => {
    const profile = this.profile();
    return profile ? ROLES[profile.role] : null;
  });
  readonly memberSince = computed(() => {
    const profile = this.profile();
    return profile ? MONTH_YEAR.format(new Date(profile.memberSince)) : '';
  });
  readonly otherSessions = computed(() => Math.max((this.profile()?.activeSessions ?? 1) - 1, 0));

  constructor() {
    this.destroyRef.onDestroy(() => { if (this.cooldown) clearInterval(this.cooldown); this.passwordForm.reset(); this.code.set(''); this.challengeId.set(''); });
    void this.load();
    if (this.securityPage) {
      void this.auth.config().then((config) => { this.googleAvailable.set(config.google); this.emailAvailable.set(config.email); }).catch(() => undefined);
    }
  }

  async load(): Promise<void> {
    if (this.loadInFlight || this.savingName() || this.savingPassword() || this.revoking() || this.loggingOut() || this.refreshingSessions() || this.securityBusy() || this.requestingCode()) return;
    this.loadInFlight = true;
    this.loading.set(true);
    this.loadError.set(false);
    try {
      const profile = await this.account.load();
      this.nameForm.reset({ fullName: profile.fullName ?? '' });
      if (!this.securityPage) return;
      this.passwordForm.controls.currentPassword.setValidators(profile.passwordLoginEnabled ? [Validators.required, accountPasswordMaxLengthValidator] : []);
      this.passwordForm.controls.currentPassword.updateValueAndValidity();
      this.sessionsStale.set(false);
      try { this.sessions.set(await this.account.sessions()); } catch { this.sessionsStale.set(true); }
    } catch {
      this.loadError.set(true);
    } finally {
      this.loading.set(false);
      this.loadInFlight = false;
    }
  }

  async canLeave(): Promise<boolean> {
    if (this.busy()) return false;
    if (!this.hasNameChanges() && !this.passwordForm.dirty && !this.code()) return true;
    return this.confirmDialog.confirm({ title: '¿Salir sin guardar?', message: 'Los cambios de tu cuenta todavía no se han guardado.', confirmLabel: 'Salir sin guardar', cancelLabel: 'Seguir editando' });
  }

  async saveName(): Promise<void> {
    if (this.busy() || this.loadError() || !this.profile()) return;
    if (this.nameForm.controls.fullName.value.trim().length < 2) this.nameForm.controls.fullName.setErrors({ trimmedLength: true });
    if (this.nameForm.invalid) {
      this.nameForm.markAllAsTouched();
      this.nameNotice.set({ tone: 'danger', text: 'Revisa tu nombre antes de guardar.' });
      return;
    }
    if (!this.hasNameChanges()) return;
    this.savingName.set(true);
    this.nameNotice.set(null);
    try {
      const profile = await this.account.update(this.nameForm.getRawValue().fullName.trim());
      this.nameForm.reset({ fullName: profile.fullName ?? '' });
      this.nameNotice.set({ tone: 'success', text: 'Tus datos se guardaron.' });
      this.restoreNameFocus();
    } catch (error) {
      this.nameNotice.set({ tone: 'danger', text: messageFrom(error, 'No pudimos guardar tus datos. Inténtalo de nuevo.') });
    } finally {
      this.savingName.set(false);
    }
  }

  async changePassword(): Promise<void> {
    if (this.busy() || this.loadError() || !this.profile()) return;
    if (!this.profile()?.passwordLoginEnabled && (!this.challengeId() || !/^\d{6}$/.test(this.code()))) {
      this.passwordNotice.set({ tone: 'danger', text: 'Solicita e ingresa el código de 6 dígitos enviado a tu correo.' });
      return;
    }
    if (this.passwordForm.invalid || this.mismatch()) {
      this.passwordForm.markAllAsTouched();
      this.passwordNotice.set({ tone: 'danger', text: 'Revisa los campos de contraseña antes de continuar.' });
      return;
    }
    const { currentPassword, newPassword } = this.passwordForm.getRawValue();
    this.savingPassword.set(true);
    this.passwordNotice.set(null);
    try {
      const wasEnabled = this.profile()?.passwordLoginEnabled;
      const { revokedSessions, notificationSent } = await this.account.changePassword(this.profile()?.passwordLoginEnabled ? currentPassword : undefined, newPassword,
        this.profile()?.passwordLoginEnabled ? undefined : { challengeId: this.challengeId(), code: this.code() });
      this.passwordForm.reset();
      this.challengeId.set(''); this.code.set('');
      this.profile.update(profile => profile ? { ...profile, passwordLoginEnabled: true } : profile);
      this.passwordForm.controls.currentPassword.setValidators([Validators.required, accountPasswordMaxLengthValidator]);
      this.passwordForm.controls.currentPassword.updateValueAndValidity();
      this.visible.set({ current: false, next: false, confirm: false });
      this.passwordNotice.set({
        tone: 'success',
        text: `${wasEnabled ? 'Contraseña actualizada.' : 'Contraseña establecida. Ya puedes usarla para iniciar sesión.'}${revokedSessions ? ' Cerramos las demás sesiones.' : ''}${notificationSent === false ? ' No pudimos enviarte el aviso por correo.' : ''}`,
      });
      await this.refreshSessions();
    } catch (error) {
      this.passwordNotice.set({ tone: 'danger', text: messageFrom(error, 'No pudimos cambiar tu contraseña. Inténtalo de nuevo.') });
    } finally {
      this.savingPassword.set(false);
    }
  }

  async requestPasswordCode(): Promise<void> {
    if (this.busy() || this.loadError() || this.resendSeconds() > 0) return;
    this.requestingCode.set(true); this.passwordNotice.set(null);
    try {
      const challenge = await this.account.requestPasswordCode();
      this.challengeId.set(challenge.challengeId); this.code.set('');
      this.resendSeconds.set(challenge.resendAfter);
      if (this.cooldown) clearInterval(this.cooldown);
      this.cooldown = setInterval(() => { this.resendSeconds.update(n => Math.max(0, n - 1)); if (!this.resendSeconds() && this.cooldown) clearInterval(this.cooldown); }, 1000);
      this.passwordNotice.set({ tone: 'success', text: 'Enviamos un código a tu correo. Vence en 10 minutos y admite hasta cinco intentos.' });
      afterNextRender(() => {
        const input = this.codeInput()?.nativeElement;
        input?.focus({ preventScroll: true });
        input?.scrollIntoView?.({ block: 'center' });
      }, { injector: this.injector });
    } catch (error) { this.passwordNotice.set({ tone: 'danger', text: messageFrom(error, 'No pudimos enviar el código. Vuelve a intentarlo.') }); }
    finally { this.requestingCode.set(false); }
  }

  async revokeOtherSessions(): Promise<void> {
    if (this.busy() || this.loadError() || this.otherSessions() === 0) return;
    const confirmed = await this.confirmDialog.confirm({
      title: '¿Cerrar sesión en los demás dispositivos?',
      message: 'Tendrás que volver a iniciar sesión en cada uno. Este dispositivo sigue conectado.',
      confirmLabel: 'Cerrar las demás',
      cancelLabel: 'Cancelar',
      tone: 'danger',
    });
    if (!confirmed || this.busy() || this.loadError() || this.otherSessions() === 0) return;
    this.revoking.set(true);
    this.sessionNotice.set(null);
    try {
      const { revokedSessions } = await this.account.revokeOtherSessions();
      this.sessionNotice.set({
        tone: 'success',
        text: revokedSessions ? `Cerramos ${this.sessionsLabel(revokedSessions)} en otros dispositivos.` : 'No había otras sesiones abiertas.',
      });
      await this.refreshSessions();
    } catch (error) {
      this.sessionNotice.set({ tone: 'danger', text: messageFrom(error, 'No pudimos cerrar las demás sesiones.') });
    } finally {
      this.revoking.set(false);
    }
  }

  async logout(): Promise<void> {
    if (this.busy()) return;
    this.loggingOut.set(true);
    try {
      await this.auth.logout();
      location.href = '/auth/login';
    } catch {
      this.sessionNotice.set({ tone: 'danger', text: 'No pudimos cerrar esta sesión. Vuelve a intentarlo.' });
    } finally { this.loggingOut.set(false); }
  }

  toggle(field: PasswordField): void {
    if (this.busy()) return;
    this.visible.update((state) => ({ ...state, [field]: !state[field] }));
  }

  invalid(control: 'fullName' | 'currentPassword' | 'newPassword' | 'confirmPassword'): boolean {
    const field = control === 'fullName' ? this.nameForm.controls.fullName : this.passwordForm.controls[control];
    return field.invalid && field.touched;
  }

  hasNameChanges(): boolean {
    this.nameValues();
    return !!this.profile() && this.nameForm.controls.fullName.value !== (this.profile()?.fullName ?? '');
  }

  passwordError(control: 'currentPassword' | 'newPassword' | 'confirmPassword'): string | null {
    const field = this.passwordForm.controls[control];
    if (control === 'confirmPassword' && this.mismatch()) return 'Las contraseñas no coinciden.';
    if (!field.touched || !field.invalid) return null;
    if (field.hasError('maxlength')) return 'Usa un máximo de 128 caracteres.';
    if (field.hasError('minlength')) return 'Usa al menos 15 caracteres.';
    return control === 'currentPassword' ? 'Escribe tu contraseña actual.' : control === 'newPassword' ? 'Escribe la nueva contraseña.' : 'Repite la nueva contraseña.';
  }

  discardName(): void {
    if (this.busy()) return;
    this.nameForm.reset({ fullName: this.profile()?.fullName ?? '' });
    this.nameNotice.set(null);
    this.restoreNameFocus();
  }

  private restoreNameFocus(): void {
    afterNextRender(() => this.nameEditor()?.nativeElement.focus({ preventScroll: true }), { injector: this.injector });
  }

  async refreshSessions(): Promise<void> {
    if (this.refreshingSessions()) return;
    this.refreshingSessions.set(true);
    try { await this.account.load(); this.sessions.set(await this.account.sessions()); this.sessionsStale.set(false); }
    catch { this.sessionsStale.set(true); }
    finally { this.refreshingSessions.set(false); }
  }

  private sessionsLabel(count: number): string {
    return count === 1 ? '1 sesión' : `${count} sesiones`;
  }

  async verifyEmail(): Promise<void> {
    if (this.securityBusy()) return;
    this.securityBusy.set(true); this.securityNotice.set(null);
    try { const result = await this.auth.resendVerification(); this.securityNotice.set({ tone: 'success', text: result.message }); }
    catch (error) { this.securityNotice.set({ tone: 'danger', text: messageFrom(error, 'No pudimos enviar el enlace. Inténtalo más tarde.') }); }
    finally { this.securityBusy.set(false); }
  }

  async linkGoogle(): Promise<void> {
    if (this.securityBusy()) return;
    this.securityBusy.set(true); this.securityNotice.set(null);
    try { await this.auth.linkGoogle(); }
    catch (error) { this.securityNotice.set({ tone: 'danger', text: messageFrom(error, 'No pudimos conectar con Google.') }); }
    finally { this.securityBusy.set(false); }
  }

  sessionDate(value: string): string { return SESSION_DATE.format(new Date(value)); }

  async revokeSession(session: AccountSession): Promise<void> {
    if (this.busy() || this.securityBusy() || session.current) return;
    if (!await this.confirmDialog.confirm({ title: '¿Cerrar esta sesión?', message: 'Este dispositivo tendrá que iniciar sesión de nuevo.', confirmLabel: 'Cerrar sesión', cancelLabel: 'Cancelar', tone: 'danger' })) return;
    if (this.busy() || this.loadError()) return;
    this.securityBusy.set(true);
    try { await this.account.revokeSession(session.sessionId); await this.refreshSessions(); this.sessionNotice.set({ tone: 'success', text: 'Sesión cerrada.' }); }
    catch (error) { this.sessionNotice.set({ tone: 'danger', text: messageFrom(error, 'No pudimos cerrar esa sesión.') }); }
    finally { this.securityBusy.set(false); }
  }
}
