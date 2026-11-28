import { RenderMode, ServerRoute } from '@angular/ssr';

export const serverRoutes: ServerRoute[] = [
  { path: 'auth/reset-password', renderMode: RenderMode.Client },
  { path: 'auth/verify-email', renderMode: RenderMode.Client },
  { path: 'auth/google/callback', renderMode: RenderMode.Client },
  // The console needs the session stored in the browser; rendering it at build time would call the API.
  // app.agopify.com is the console host, so console pages live at the URL root.
  {
    path: 'products/**',
    renderMode: RenderMode.Client
  },
  {
    path: 'shipping/**',
    renderMode: RenderMode.Client
  },
  {
    path: 'store/**',
    renderMode: RenderMode.Client
  },
  {
    path: 'get-started/**',
    renderMode: RenderMode.Client
  },
  {
    path: 'seller/**',
    renderMode: RenderMode.Client
  },
  {
    path: 'channels/**',
    renderMode: RenderMode.Client
  },
  {
    path: 'messages/**',
    renderMode: RenderMode.Client
  },
  {
    path: 'orders/**',
    renderMode: RenderMode.Client
  },
  {
    path: 'metrics/**',
    renderMode: RenderMode.Client
  },
  {
    path: 'inventory/**',
    renderMode: RenderMode.Client
  },
  {
    path: 'coupons/**',
    renderMode: RenderMode.Client
  },
  {
    path: 'payments/**',
    renderMode: RenderMode.Client
  },
  {
    path: 'integrations/**',
    renderMode: RenderMode.Client
  },
  {
    path: 'commerce-integrations/**',
    renderMode: RenderMode.Client
  },
  {
    path: 'plans/**',
    renderMode: RenderMode.Client
  },
  {
    path: 'billing/**',
    renderMode: RenderMode.Client
  },
  {
    path: 'domain/**',
    renderMode: RenderMode.Client
  },
  {
    path: 'instagram/**',
    renderMode: RenderMode.Client
  },
  {
    path: 'tracking/**',
    renderMode: RenderMode.Client
  },
  {
    path: 'team/**',
    renderMode: RenderMode.Client
  },
  {
    path: 'settings/**',
    renderMode: RenderMode.Client
  },
  {
    path: 'profile/**',
    renderMode: RenderMode.Client
  },
  {
    path: 'help/**',
    renderMode: RenderMode.Client
  },
  {
    path: 'tiktok-live/**',
    renderMode: RenderMode.Client
  },
  {
    path: 'invite/:token',
    renderMode: RenderMode.Client
  },
  {
    path: 'payment/:state',
    renderMode: RenderMode.Prerender,
    getPrerenderParams: async () => [{ state: 'success' }, { state: 'pending' }, { state: 'failure' }]
  },
  {
    path: '**',
    renderMode: RenderMode.Prerender
  }
];
