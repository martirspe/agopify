import { canonicalFilterUrl } from './core/routing/filter-url.guard';
import { Route, Routes } from '@angular/router';
import { platformGuard } from './core/api/platform-api.service';
import { authGuard } from './core/auth/auth.guard';
import { SELLER_SECTIONS } from './features/seller/seller-config';


import { marketingRedirectGuard } from './core/marketing-redirect.guard';

export const routes: Routes = [
  ...['legal', 'terminos', 'privacidad', 'cookies', 'planes-pagos-y-reembolsos', 'tratamiento-de-datos', 'uso-aceptable'].map(path => ({ path, canActivate: [marketingRedirectGuard], children: [] })),
  { path: 'platform/login', title: 'Acceso de operaciones — Agopify', data: { authContext: 'platform' }, loadComponent: () => import('./features/auth/login.page').then(m => m.LoginPage) },
  { path: 'platform', canActivate: [platformGuard], canActivateChild: [platformGuard], loadComponent: () => import('./features/platform/platform-shell.layout').then(m => m.PlatformShellLayout), children: [
    { path: '', pathMatch: 'full', redirectTo: 'overview' },
    { path: 'tenants/:id', title: 'Detalle del negocio — Operaciones — Agopify', data: { section: 'tenants' }, loadComponent: () => import('./features/platform/platform.page').then(m => m.PlatformPage), canDeactivate: [(component: import('./features/platform/platform.page').PlatformPage) => component.canLeave()] },
    ...(['overview', 'tenants', 'payments', 'operators', 'audit'] as const).map(section => ({ path: section, title: `${({ overview: 'Resumen', tenants: 'Negocios', payments: 'Suscripciones y pagos', operators: 'Operadores', audit: 'Auditoría' })[section]} — Operaciones — Agopify`, data: { section }, loadComponent: () => import('./features/platform/platform.page').then(m => m.PlatformPage), canDeactivate: [(component: import('./features/platform/platform.page').PlatformPage) => component.canLeave()] })),
  ] },
  ...([
    ['auth/forgot-password', 'forgot'], ['auth/reset-password', 'reset'],
    ['auth/verify-email', 'verify'], ['auth/google/callback', 'google'],
  ] as const).map(([path, authMode]): Route => ({
    path, title: `${({ forgot: 'Recuperar contraseña', reset: 'Cambiar contraseña', verify: 'Verificar correo', google: 'Acceso con Google' })[authMode]} — Agopify`, data: { authMode },
    loadComponent: () => import('./features/auth/auth-action.page').then((m) => m.AuthActionPage),
  })),


  {
    path: 'auth/login', title: 'Iniciar sesión — Agopify',
    loadComponent: () =>
      import('./features/auth/login.page').then((m) => m.LoginPage),
  },
  {
    path: 'auth/register', title: 'Crear cuenta — Agopify',
    loadComponent: () =>
      import('./features/auth/register.page').then((m) => m.RegisterPage),
  },
  {
    path: 'invite/:token', title: 'Aceptar invitación — Agopify',
    loadComponent: () =>
      import('./features/auth/invite.page').then((m) => m.InvitePage),
  },
  {
    path: 'payment/:state',
    title: (route) => `${({ success: 'Pago recibido', pending: 'Pago en proceso', failure: 'Pago no completado' } as Record<string, string>)[route.paramMap.get('state') ?? ''] ?? 'Pago en proceso'} — Agopify`,
    loadComponent: () =>
      import('./features/payment-result/payment-result.page').then(
        (m) => m.PaymentResultPage,
      ),
  },
  {
    // Full-screen workspace outside the console shell; declared before the console workspace.
    path: 'store/editor', title: 'Editor de tienda — Agopify',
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
      { path: 'tiktok-live', pathMatch: 'full', redirectTo: 'channels/tiktok-live' },
      { path: 'channels/tiktok-live/active', title: 'TikTok LIVE — Agopify', data: { openActiveSession: true }, loadComponent: () => import('./features/live/live.page').then((m) => m.LivePage) },
      { path: 'channels/tiktok-live', title: 'TikTok LIVE — Agopify', loadComponent: () => import('./features/live/live.page').then((m) => m.LivePage) },
      {
        path: 'customers', title: 'Clientes — Agopify',
        loadComponent: () => import('./features/customers/customers.page').then(m => m.CustomersPage),
      },
      {
        path: 'customers/:customerKey', title: 'Ficha del cliente — Agopify',
        loadComponent: () => import('./features/customers/customer-detail.page').then(m => m.CustomerDetailPage),
      },
      {
        path: 'marketing', title: 'Marketing — Agopify',
        loadComponent: () => import('./features/marketing/marketing.page').then(m => m.MarketingPage),
      },
      {
        path: 'products/collections', canActivate: [canonicalFilterUrl('collections')], runGuardsAndResolvers: 'paramsOrQueryParamsChange', title: 'Colecciones — Agopify',
        loadComponent: () => import('./features/catalog/collections.page').then(m => m.CollectionsPage),
      },
      {
        path: 'products', title: 'Productos — Agopify',
        canDeactivate: [(component: import('./features/catalog/products.page').ProductsPage) => component.canLeaveEditor()],
        loadComponent: () =>
          import('./features/catalog/products.page').then((m) => m.ProductsPage),
      },
      {
        path: 'products/import', title: 'Importar catálogo — Agopify',
        loadComponent: () =>
          import('./features/catalog/catalog-import.page').then((m) => m.CatalogImportPage),
      },
      {
        path: 'store', title: 'Tienda online — Agopify',
        loadComponent: () =>
          import('./features/store/store.page').then((m) => m.StorePage),
      },
      {
        path: '',
        title: 'Inicio — Agopify',
        pathMatch: 'full',
        loadComponent: () =>
          import('./features/get-started/get-started.page').then(
            (m) => m.GetStartedPage,
          ),
      },
      { path: 'seller', pathMatch: 'full', redirectTo: 'seller/profile' },
      { path: 'seller/knowledge', pathMatch: 'full', redirectTo: '/knowledge' },
      {
        path: 'knowledge', title: 'Conocimiento del negocio — Agopify',
        loadComponent: () =>
          import('./features/knowledge/knowledge.page').then((m) => m.KnowledgePage),
      },
      {
        path: 'seller/:section',
        title: (route) => `${SELLER_SECTIONS.find(section => section.id === route.paramMap.get('section'))?.label ?? SELLER_SECTIONS[0].label} — Ago — Agopify`,
        runGuardsAndResolvers: 'paramsOrQueryParamsChange',
        canDeactivate: [(component: import('./features/seller/seller.page').SellerPage, _route, _state, nextState) => component.canLeave(nextState.url)],
        loadComponent: () =>
          import('./features/seller/seller.page').then((m) => m.SellerPage),
      },
      {
        path: 'channels', canActivate: [canonicalFilterUrl('channels')], runGuardsAndResolvers: 'paramsOrQueryParamsChange', title: 'Canales — Agopify',
        loadComponent: () =>
          import('./features/channels/channels.page').then(
            (m) => m.ChannelsPage,
          ),
      },
      {
        path: 'messages', title: 'Mensajes — Agopify',
        loadComponent: () =>
          import('./features/messages/messages.page').then(
            (m) => m.MessagesPage,
          ),
      },
      {
        path: 'orders/drafts/new', title: 'Crear pedido — Agopify',
        data: { orderScope: 'drafts', createDraft: true },
        loadComponent: () => import('./features/orders/orders.page').then(m => m.OrdersPage),
      },
      {
        path: 'orders/drafts', canActivate: [canonicalFilterUrl('orders')], runGuardsAndResolvers: 'paramsOrQueryParamsChange', title: 'Borradores — Agopify', data: { orderScope: 'drafts' },
        loadComponent: () => import('./features/orders/orders.page').then(m => m.OrdersPage),
      },
      {
        path: 'orders/abandoned', canActivate: [canonicalFilterUrl('orders')], runGuardsAndResolvers: 'paramsOrQueryParamsChange', title: 'Pedidos abandonados — Agopify', data: { orderScope: 'abandoned' },
        loadComponent: () => import('./features/orders/orders.page').then(m => m.OrdersPage),
      },
      {
        path: 'orders/:orderId', title: 'Detalle del pedido — Agopify',
        data: { orderDetail: true },
        loadComponent: () => import('./features/orders/orders.page').then(m => m.OrdersPage),
      },
      {
        path: 'orders', canActivate: [canonicalFilterUrl('orders')], runGuardsAndResolvers: 'paramsOrQueryParamsChange', title: 'Pedidos — Agopify',
        loadComponent: () =>
          import('./features/orders/orders.page').then((m) => m.OrdersPage),
      },
      {
        path: 'appointments', title: 'Reservas — Agopify',
        loadComponent: () => import('./features/appointments/appointments.page').then((m) => m.AppointmentsPage),
      },
      {
        path: 'metrics', title: 'Métricas — Agopify',
        loadComponent: () =>
          import('./features/metrics/metrics.page').then((m) => m.MetricsPage),
      },
      {
        path: 'inventory', canActivate: [canonicalFilterUrl('inventory')], runGuardsAndResolvers: 'paramsOrQueryParamsChange', title: 'Inventario — Agopify',
        loadComponent: () =>
          import('./features/inventory/inventory.page').then((m) => m.InventoryPage),
      },
      { path: 'coupons', pathMatch: 'full', redirectTo: 'discounts' },
      {
        path: 'discounts', title: 'Descuentos — Agopify',
        loadComponent: () =>
          import('./features/coupons/coupons.page').then((m) => m.CouponsPage),
      },
      {
        path: 'payments', title: 'Cobros — Agopify',
        loadComponent: () =>
          import('./features/payments/payments.page').then((m) => m.PaymentsPage),
      },
      {
        path: 'integrations', title: 'Integraciones — Agopify',
        loadComponent: () =>
          import('./features/integrations/integrations.page').then(
            (m) => m.IntegrationsPage,
          ),
      },
      {
        path: 'commerce-integrations', title: 'Catálogos conectados — Agopify',
        loadComponent: () =>
          import('./features/commerce-integrations/commerce-integrations.page').then(
            (m) => m.CommerceIntegrationsPage,
          ),
      },
      {
        path: 'plans', title: 'Tu plan — Agopify',
        loadComponent: () =>
          import('./features/billing/plans.page').then((m) => m.PlansPage),
      },
        {
          path: 'billing', title: 'Facturación — Agopify',
          loadComponent: () => import('./features/billing/billing-history.page').then((m) => m.BillingHistoryPage),
        },
      {
        path: 'domain', title: 'Dominio de tu tienda — Agopify',
        loadComponent: () =>
          import('./features/domain/domain.page').then((m) => m.DomainPage),
      },
      {
        path: 'instagram', title: 'Instagram — Agopify',
        loadComponent: () =>
          import('./features/instagram/instagram.page').then((m) => m.InstagramPage),
      },
      {
        path: 'tracking', title: 'Seguimiento y analítica — Agopify',
        loadComponent: () =>
          import('./features/tracking/tracking.page').then((m) => m.TrackingPage),
      },
      {
        path: 'team', title: 'Equipo — Agopify',
        loadComponent: () =>
          import('./features/team/team.page').then((m) => m.TeamPage),
      },
      {
        path: 'settings/shipping', title: 'Envíos — Agopify',
        loadComponent: () =>
          import('./features/shipping/shipping.page').then((m) => m.ShippingPage),
      },
      {
        path: 'settings', title: 'Ajustes del negocio — Agopify',
        loadComponent: () =>
          import('./features/settings/settings.page').then(
            (m) => m.SettingsPage,
          ),
      },
      {
        path: 'profile/security', title: 'Seguridad de tu cuenta — Agopify',
        data: { security: true },
        canDeactivate: [(component: import('./features/profile/profile.page').ProfilePage) => component.canLeave()],
        loadComponent: () => import('./features/profile/profile.page').then((m) => m.ProfilePage),
      },
      {
        path: 'profile', title: 'Mi cuenta — Agopify',
        canDeactivate: [(component: import('./features/profile/profile.page').ProfilePage) => component.canLeave()],
        loadComponent: () =>
          import('./features/profile/profile.page').then((m) => m.ProfilePage),
      },
      {
        path: 'help', title: 'Centro de ayuda — Agopify',
        loadComponent: () =>
          import('./features/help/help.page').then((m) => m.HelpPage),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
