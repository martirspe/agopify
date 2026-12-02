import { Route, Routes } from '@angular/router';
import { platformGuard } from './core/api/platform-api.service';
import { authGuard } from './core/auth/auth.guard';


import { marketingRedirectGuard } from './core/marketing-redirect.guard';

export const routes: Routes = [
  ...['legal', 'terminos', 'privacidad', 'cookies', 'planes-pagos-y-reembolsos', 'tratamiento-de-datos', 'uso-aceptable'].map(path => ({ path, canActivate: [marketingRedirectGuard], children: [] })),
  { path: 'platform/login', data: { authContext: 'platform' }, loadComponent: () => import('./features/auth/login.page').then(m => m.LoginPage) },
  { path: 'platform', canActivate: [platformGuard], canActivateChild: [platformGuard], loadComponent: () => import('./features/platform/platform-shell.layout').then(m => m.PlatformShellLayout), children: [
    { path: '', pathMatch: 'full', redirectTo: 'overview' },
    { path: 'tenants/:id', data: { section: 'tenants' }, loadComponent: () => import('./features/platform/platform.page').then(m => m.PlatformPage), canDeactivate: [(component: import('./features/platform/platform.page').PlatformPage) => component.canLeave()] },
    ...(['overview', 'tenants', 'payments', 'operators', 'audit'] as const).map(section => ({ path: section, data: { section }, loadComponent: () => import('./features/platform/platform.page').then(m => m.PlatformPage), canDeactivate: [(component: import('./features/platform/platform.page').PlatformPage) => component.canLeave()] })),
  ] },
  ...([
    ['auth/forgot-password', 'forgot'], ['auth/reset-password', 'reset'],
    ['auth/verify-email', 'verify'], ['auth/google/callback', 'google'],
  ] as const).map(([path, authMode]): Route => ({
    path, data: { authMode },
    loadComponent: () => import('./features/auth/auth-action.page').then((m) => m.AuthActionPage),
  })),


  {
    path: 'auth/login',
    loadComponent: () =>
      import('./features/auth/login.page').then((m) => m.LoginPage),
  },
  {
    path: 'auth/register',
    loadComponent: () =>
      import('./features/auth/register.page').then((m) => m.RegisterPage),
  },
  {
    path: 'invite/:token',
    loadComponent: () =>
      import('./features/auth/invite.page').then((m) => m.InvitePage),
  },
  {
    path: 'payment/:state',
    loadComponent: () =>
      import('./features/payment-result/payment-result.page').then(
        (m) => m.PaymentResultPage,
      ),
  },
  {
    // Full-screen workspace outside the console shell; declared before the console workspace.
    path: 'store/editor',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/store/store-editor.page').then((m) => m.StoreEditorPage),
  },
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./layout/console-shell.layout').then((m) => m.ConsoleShellLayout),
    children: [
      { path: 'tiktok-live', loadComponent: () => import('./features/live/live.page').then((m) => m.LivePage) },
      {
        path: 'products',
        loadComponent: () =>
          import('./features/catalog/products.page').then((m) => m.ProductsPage),
      },
      {
        path: 'products/import',
        loadComponent: () =>
          import('./features/catalog/catalog-import.page').then((m) => m.CatalogImportPage),
      },
      {
        path: 'shipping',
        loadComponent: () =>
          import('./features/shipping/shipping.page').then((m) => m.ShippingPage),
      },
      {
        path: 'store',
        loadComponent: () =>
          import('./features/store/store.page').then((m) => m.StorePage),
      },
      {
        path: '',
        pathMatch: 'full',
        loadComponent: () =>
          import('./features/get-started/get-started.page').then(
            (m) => m.GetStartedPage,
          ),
      },
      { path: 'seller', pathMatch: 'full', redirectTo: 'seller/profile' },
      { path: 'seller/knowledge', pathMatch: 'full', redirectTo: '/knowledge' },
      {
        path: 'knowledge',
        loadComponent: () =>
          import('./features/knowledge/knowledge.page').then((m) => m.KnowledgePage),
      },
      {
        path: 'seller/:section',
        runGuardsAndResolvers: 'paramsOrQueryParamsChange',
        canDeactivate: [(component: import('./features/seller/seller.page').SellerPage, _route, _state, nextState) => component.canLeave(nextState.url)],
        loadComponent: () =>
          import('./features/seller/seller.page').then((m) => m.SellerPage),
      },
      {
        path: 'channels',
        loadComponent: () =>
          import('./features/channels/channels.page').then(
            (m) => m.ChannelsPage,
          ),
      },
      {
        path: 'messages',
        loadComponent: () =>
          import('./features/messages/messages.page').then(
            (m) => m.MessagesPage,
          ),
      },
      {
        path: 'orders',
        loadComponent: () =>
          import('./features/orders/orders.page').then((m) => m.OrdersPage),
      },
      {
        path: 'appointments',
        loadComponent: () => import('./features/appointments/appointments.page').then((m) => m.AppointmentsPage),
      },
      {
        path: 'metrics',
        loadComponent: () =>
          import('./features/metrics/metrics.page').then((m) => m.MetricsPage),
      },
      {
        path: 'inventory',
        loadComponent: () =>
          import('./features/inventory/inventory.page').then((m) => m.InventoryPage),
      },
      {
        path: 'coupons',
        loadComponent: () =>
          import('./features/coupons/coupons.page').then((m) => m.CouponsPage),
      },
      {
        path: 'payments',
        loadComponent: () =>
          import('./features/payments/payments.page').then((m) => m.PaymentsPage),
      },
      {
        path: 'integrations',
        loadComponent: () =>
          import('./features/integrations/integrations.page').then(
            (m) => m.IntegrationsPage,
          ),
      },
      {
        path: 'commerce-integrations',
        loadComponent: () =>
          import('./features/commerce-integrations/commerce-integrations.page').then(
            (m) => m.CommerceIntegrationsPage,
          ),
      },
      {
        path: 'plans',
        loadComponent: () =>
          import('./features/billing/plans.page').then((m) => m.PlansPage),
      },
        {
          path: 'billing',
          loadComponent: () => import('./features/billing/billing-history.page').then((m) => m.BillingHistoryPage),
        },
      {
        path: 'domain',
        loadComponent: () =>
          import('./features/domain/domain.page').then((m) => m.DomainPage),
      },
      {
        path: 'instagram',
        loadComponent: () =>
          import('./features/instagram/instagram.page').then((m) => m.InstagramPage),
      },
      {
        path: 'tracking',
        loadComponent: () =>
          import('./features/tracking/tracking.page').then((m) => m.TrackingPage),
      },
      {
        path: 'team',
        loadComponent: () =>
          import('./features/team/team.page').then((m) => m.TeamPage),
      },
      {
        path: 'settings',
        loadComponent: () =>
          import('./features/settings/settings.page').then(
            (m) => m.SettingsPage,
          ),
      },
      {
        path: 'profile/security',
        data: { security: true },
        canDeactivate: [(component: import('./features/profile/profile.page').ProfilePage) => component.canLeave()],
        loadComponent: () => import('./features/profile/profile.page').then((m) => m.ProfilePage),
      },
      {
        path: 'profile',
        canDeactivate: [(component: import('./features/profile/profile.page').ProfilePage) => component.canLeave()],
        loadComponent: () =>
          import('./features/profile/profile.page').then((m) => m.ProfilePage),
      },
      {
        path: 'help',
        loadComponent: () =>
          import('./features/help/help.page').then((m) => m.HelpPage),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
