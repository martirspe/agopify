import { Routes } from '@angular/router';
import { consoleRedirectGuard } from './core/console-redirect.guard';
import type { LegalSlug } from './features/legal/legal-content';
const legal = (path: string, slug?: LegalSlug) => ({ path, data: { slug }, loadComponent: () => import('./features/legal/legal.page').then(m => m.LegalPage) });
export const routes: Routes = [
  { path: '', pathMatch: 'full', loadComponent: () => import('./features/marketing/marketing-home.page').then(m => m.MarketingHomePage) },
  legal('legal'),
  ...(['terminos', 'planes-pagos-y-reembolsos', 'privacidad', 'cookies', 'tratamiento-de-datos', 'uso-aceptable'] as LegalSlug[]).map(slug => legal(slug, slug)),
  { path: '**', canActivate: [consoleRedirectGuard], children: [] },
];
