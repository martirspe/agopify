import { DOCUMENT } from '@angular/common';
import { inject } from '@angular/core';
import { CanActivateFn } from '@angular/router';
import { environment } from '../../environments/environment';

/** Legacy private links retain query/fragment while moving to the console origin. */
export const consoleRedirectGuard: CanActivateFn = (_route, state) => {
  inject(DOCUMENT).defaultView?.location.assign(`${environment.consoleUrl}${state.url}`);
  return false;
};
