import { ConsoleAccountMenuComponent } from '../../layout/console-account-menu.component';
import { ConsoleSidebarComponent } from '../../layout/console-sidebar.component';
import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  computed,
  inject,
  signal,
} from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { ConsoleWorkspaceComponent } from '../../layout/console-workspace.component';
import { ConsoleBrandRowComponent } from '../../layout/console-brand-row.component';
import {
  ConsoleNavigationLinksComponent,
  type ConsoleNavigationItem,
} from '../../layout/console-navigation-links.component';
import { ConsoleRailTooltipDirective } from '../../layout/console-rail-tooltip.directive';
import { DsIconComponent, DsModalDirective, DsBannerComponent, DsLinkComponent } from '@agopify/ui';
import { PlatformApiService, platformError } from '../../core/api/platform-api.service';
import type { PlatformPage } from './platform.page';

@Component({
  selector: 'app-platform-shell',
  standalone: true,
  imports: [
    ConsoleAccountMenuComponent,
    DsLinkComponent,
    RouterOutlet,
    ConsoleWorkspaceComponent,
    ConsoleSidebarComponent,
    ConsoleBrandRowComponent,
    ConsoleNavigationLinksComponent,
    ConsoleRailTooltipDirective,
    DsIconComponent,
    DsModalDirective,
    DsBannerComponent,
  ],
  templateUrl: './platform-shell.layout.html',
  host: { class: 'tw:fixed tw:inset-0 tw:block tw:overflow-hidden' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlatformShellLayout {
  readonly api = inject(PlatformApiService);
  private readonly router = inject(Router);
  private page: PlatformPage | null = null;
  readonly error = signal('');
  readonly busy = signal(false);
  readonly collapsed = signal(false);
  readonly mobileNavOpen = signal(false);
  readonly paletteOpen = signal(false);
  readonly query = signal('');
  readonly selected = signal(0);
  readonly currentPath = signal('');
  readonly initials = computed(() =>
    (this.api.user()?.fullName || this.api.user()?.email || 'A').slice(0, 1).toUpperCase(),
  );
  readonly groups = computed(() => [
    {
      id: 'platform',
      label: 'Operaciones',
      items: this.links.filter((link) => this.api.can(link.permission)),
    },
  ]);
  readonly results = computed(() =>
    this.groups()[0].items.filter((link) =>
      link.label.toLocaleLowerCase('es').includes(this.query().toLocaleLowerCase('es')),
    ),
  );
  readonly navigationActive = (item: ConsoleNavigationItem) =>
    this.currentPath() === item.path || this.currentPath().startsWith(item.path + '/');
  readonly links = [
    { path: '/platform/overview', icon: 'home', label: 'Resumen', permission: 'metrics.read' },
    { path: '/platform/tenants', icon: 'store', label: 'Negocios', permission: 'tenants.read' },
    {
      path: '/platform/payments',
      icon: 'creditCard',
      label: 'Suscripciones y pagos',
      permission: 'billing.read',
    },
    {
      path: '/platform/operators',
      icon: 'users',
      label: 'Operadores',
      permission: 'operators.manage',
    },
    { path: '/platform/audit', icon: 'shieldCheck', label: 'Auditoría', permission: 'audit.read' },
  ] as const;

  @HostListener('document:keydown', ['$event'])
  shortcut(event: KeyboardEvent) {
    if (!(event.ctrlKey || event.metaKey)) return;
    if (event.key.toLowerCase() === 'b') {
      event.preventDefault();
      this.collapsed.update((value) => !value);
    }
    if (event.key.toLowerCase() === 'k') {
      event.preventDefault();
      this.openSearch();
    }
  }
  toggleNavigation() {
    this.collapsed.update((value) => !value);
  }
  openSearch() {
    this.mobileNavOpen.set(false);
    this.query.set('');
    this.selected.set(0);
    this.paletteOpen.set(true);
  }
  search(value: string) {
    this.query.set(value);
    this.selected.set(0);
  }
  searchKey(event: KeyboardEvent) {
    const count = this.results().length;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      this.selected.update((value) =>
        Math.max(0, Math.min(count - 1, value + (event.key === 'ArrowDown' ? 1 : -1))),
      );
    }
    if (event.key === 'Enter' && count) {
      event.preventDefault();
      this.openPage(this.results()[this.selected()]?.path ?? this.results()[0].path);
    }
  }
  openPage(path: string) {
    this.paletteOpen.set(false);
    void this.router.navigateByUrl(path);
  }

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
    this.currentPath.set(this.router.url ?? '');
    main.focus();
  }
}
