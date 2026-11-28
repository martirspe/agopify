import { DOCUMENT } from '@angular/common';
import { inject } from '@angular/core';
import { CanActivateFn } from '@angular/router';
import { environment } from '../../environments/environment';

/** Public policies are owned by the commercial website. No credentials cross origins. */
export const marketingRedirectGuard: CanActivateFn = (_route, state) => {
  inject(DOCUMENT).defaultView?.location.assign(`${environment.marketingUrl}${state.url}`);
  return false;
};
