import { isPlatformBrowser } from '@angular/common';
import { inject, PLATFORM_ID } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthApiService } from './auth-api.service';

/**
 * Console auth gate. Browser hydration restores the session through the HttpOnly cookie.
 * SSR does not attempt to read a browser session.
 */
export const authGuard: CanActivateFn = async (_route, state) => {
  const auth = inject(AuthApiService);
  const router = inject(Router);
  const platformId = inject(PLATFORM_ID);

  if (!isPlatformBrowser(platformId)) {
    return true;
  }

  if (await auth.ensureSession()) {
    return true;
  }
  return router.createUrlTree(['/auth/login'], { queryParams: { redirect: state.url } });
};
