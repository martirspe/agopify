import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { DsButtonComponent, DsBannerComponent } from '@agopify/ui';
import { PlatformApiService, platformError } from '../../core/api/platform-api.service';
import type { PlatformPage } from './platform.page';

@Component({
  selector: 'app-platform-shell',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, RouterOutlet, DsButtonComponent, DsBannerComponent],
  templateUrl: './platform-shell.layout.html',
  styleUrl: './platform.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlatformShellLayout {
  readonly api = inject(PlatformApiService);
  private readonly router = inject(Router);
  private page: PlatformPage | null = null;
  readonly error = signal('');
  readonly busy = signal(false);
  readonly links = [
    { path: 'overview', label: 'Resumen', permission: 'metrics.read' },
    { path: 'tenants', label: 'Negocios', permission: 'tenants.read' },
    { path: 'payments', label: 'Suscripciones y pagos', permission: 'billing.read' },
    { path: 'operators', label: 'Operadores', permission: 'operators.manage' },
    { path: 'audit', label: 'Auditoría', permission: 'audit.read' },
  ];
  async logout() {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      if (this.page && !(await this.page.canLeave())) return;
      await this.api.logout();
      this.page?.allowExitAfterLogout();
      await this.router.navigateByUrl('/platform/login');
    } catch (error) {
      this.error.set(platformError(error));
    } finally {
      this.busy.set(false);
    }
  }
  activate(page: PlatformPage, main: HTMLElement) {
    this.page = page;
    main.focus();
  }
}
