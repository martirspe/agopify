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
import { Router } from '@angular/router';
import { DsBannerComponent, DsButtonComponent, DsTurnstileComponent } from '@agopify/ui';
import { PlatformApiService, platformError } from '../../core/api/platform-api.service';

@Component({
  selector: 'app-platform-login',
  standalone: true,
  imports: [ReactiveFormsModule, DsBannerComponent, DsButtonComponent, DsTurnstileComponent],
  templateUrl: './platform-login.page.html',
  styleUrl: './platform.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlatformLoginPage {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly api = inject(PlatformApiService);
  private readonly router = inject(Router);
  private readonly challenge = viewChild(DsTurnstileComponent);
  readonly key = signal<string | null>(null);
  readonly ready = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly form = inject(FormBuilder).nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });
  constructor() {
    afterNextRender(async () => {
      try {
        this.key.set(await this.api.turnstileSiteKey());
        this.ready.set(true);
      } catch {
        this.error.set('No pudimos preparar el acceso. Recarga la página.');
      }
    });
  }
  async submit() {
    if (this.busy() || !this.ready()) return;
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      queueMicrotask(() =>
        this.host.nativeElement.querySelector<HTMLElement>('input.ng-invalid')?.focus(),
      );
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      const token = await this.challenge()?.waitForToken();
      await this.api.login(
        this.form.controls.email.value,
        this.form.controls.password.value,
        token ?? undefined,
      );
      this.form.controls.password.reset();
      await this.router.navigateByUrl('/platform/overview');
    } catch (error) {
      this.error.set(platformError(error));
    } finally {
      this.busy.set(false);
      this.challenge()?.reset();
    }
  }
}
