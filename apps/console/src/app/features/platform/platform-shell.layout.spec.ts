import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PlatformApiService } from '../../core/api/platform-api.service';
import { PlatformShellLayout } from './platform-shell.layout';
import type { PlatformPage } from './platform.page';

afterEach(() => TestBed.resetTestingModule());
function setup(leave: boolean) {
  const logout = vi.fn().mockResolvedValue(undefined);
  const navigateByUrl = vi.fn().mockResolvedValue(true);
  const page = { canLeave: vi.fn().mockResolvedValue(leave), allowExitAfterLogout: vi.fn() };
  TestBed.configureTestingModule({ providers: [
    { provide: PlatformApiService, useValue: { logout } },
    { provide: Router, useValue: { navigateByUrl } },
  ] });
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
