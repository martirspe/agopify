import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlatformApiService } from '../../core/api/platform-api.service';
import { PlatformShellLayout } from './platform-shell.layout';
import type { PlatformPage } from './platform.page';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';

afterEach(() => TestBed.resetTestingModule());
function setup(leave: boolean) {
  const logout = vi.fn().mockResolvedValue(undefined);
  const navigateByUrl = vi.fn().mockResolvedValue(true);
  const page = { canLeave: vi.fn().mockResolvedValue(leave), allowExitAfterLogout: vi.fn() };
  TestBed.configureTestingModule({
    providers: [
      { provide: PlatformApiService, useValue: { logout } },
      { provide: Router, useValue: { navigateByUrl } },
    ],
  });
  const shell = TestBed.runInInjectionContext(() => new PlatformShellLayout());
  shell.activate(page as unknown as PlatformPage, document.createElement('main'));
  return { shell, logout, navigateByUrl, page };
}

describe('Platform logout', () => {
  it('preserves the session when leaving an operation is denied', async () => {
    const { shell, logout, navigateByUrl } = setup(false);
    await shell.logout();
    expect(logout).not.toHaveBeenCalled();
    expect(navigateByUrl).not.toHaveBeenCalled();
  });
  it('keeps unsaved changes and the current view when server logout fails', async () => {
    const { shell, logout, navigateByUrl, page } = setup(true);
    logout.mockRejectedValue(new Error('Offline'));
    await shell.logout();
    expect(page.allowExitAfterLogout).not.toHaveBeenCalled();
    expect(navigateByUrl).not.toHaveBeenCalled();
    expect(shell.error()).toContain('No pudimos completar');
  });
  it('leaves after server revocation without prompting twice for discarded edits', async () => {
    const { shell, navigateByUrl, page } = setup(true);
    await shell.logout();
    expect(page.allowExitAfterLogout).toHaveBeenCalledOnce();
    expect(navigateByUrl).toHaveBeenCalledWith('/platform/login');
  });
});

describe('Shared console navigation in platform context', () => {
  it('uses the same chrome and navigation components while hiding unauthorized destinations', async () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener() {},
      removeEventListener() {},
    }));
    try {
      const permissions = ['tenants.read', 'billing.read', 'metrics.read', 'audit.read'];
      TestBed.configureTestingModule({
        imports: [PlatformShellLayout],
        providers: [
          provideRouter([]),
          {
            provide: PlatformApiService,
            useValue: {
              can: (permission: string) => permissions.includes(permission),
              user: signal({ email: 'fixture@example.test', platformRole: 'ADMIN' }),
            },
          },
        ],
      });
      const fixture = TestBed.createComponent(PlatformShellLayout);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      const host: HTMLElement = fixture.nativeElement;
      expect(host.querySelector('app-console-workspace')).not.toBeNull();
      expect(host.querySelector('app-console-sidebar #console-navigation')).not.toBeNull();
      expect(host.querySelector('#console-navigation app-console-brand-row')).not.toBeNull();
      expect(host.querySelector('#console-navigation app-console-navigation-links')).not.toBeNull();
      const accountMenu = host.querySelector('app-console-account-menu #platform-account');
      expect(accountMenu?.textContent).toContain('fixture@example.test');
      expect(accountMenu?.querySelector('ds-appearance button[role="menuitem"]')).not.toBeNull();
      expect(accountMenu?.querySelector('a[role="menuitem"]')).toBeNull();
      fixture.componentInstance.busy.set(true);
      fixture.detectChanges();
      expect(accountMenu?.querySelector<HTMLButtonElement>('[aria-label="Sesión"] button')?.disabled).toBe(true);
      fixture.componentInstance.busy.set(false);
      expect(host.querySelector('main .console-workspace-scroll')).not.toBeNull();
      expect(host.querySelector('a[href="/platform/operators"]')).toBeNull();
      fixture.componentInstance.currentPath.set('/platform/tenants/fixture');
      fixture.detectChanges();
      expect(host.querySelector('a[href="/platform/tenants"]')?.getAttribute('aria-current')).toBe(
        'page',
      );
      fixture.componentInstance.toggleNavigation();
      fixture.detectChanges();
      expect(host.querySelector('#console-navigation')?.hasAttribute('data-collapsed')).toBe(true);
      fixture.componentInstance.mobileNavOpen.set(true);
      fixture.detectChanges();
      await fixture.whenStable();
      const drawer = host.querySelector('app-console-sidebar dialog') as HTMLDialogElement;
      expect(drawer).not.toBeNull();
      expect(drawer.querySelector('a[href="/platform/tenants"]')).not.toBeNull();
      expect(drawer.querySelector('a[href="/platform/operators"]')).toBeNull();
      expect(drawer.querySelector('app-console-account-menu #platform-account-mobile')).not.toBeNull();
      drawer.dispatchEvent(new Event('cancel', { cancelable: true }));
      fixture.detectChanges();
      expect(fixture.componentInstance.mobileNavOpen()).toBe(false);
      expect(host.querySelector('app-console-sidebar dialog')).toBeNull();
      fixture.componentInstance.openSearch();
      fixture.componentInstance.search('pagos');
      expect(fixture.componentInstance.results().map((item) => item.path)).toEqual([
        '/platform/payments',
      ]);
      fixture.destroy();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
