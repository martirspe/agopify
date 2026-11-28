import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import express from 'express';
import { join } from 'node:path';
import { registerMetaCapi } from './meta-capi';

const browserDistFolder = join(import.meta.dirname, '../browser');
const LOOPBACK_IP_HOST = /^(?:127\.0\.0\.1|\[::1\])(:\d+)?$/;
const isStandaloneServer = isMainModule(import.meta.url) || Boolean(process.env['pm_id']);

const app = express();
const angularApp = new AngularNodeAppEngine();
registerMetaCapi(app);

/** Dev server only: SSR allows just the `localhost` host, so loopback IP URLs move there. */
if (!isStandaloneServer) {
  app.use((req, res, next) => {
    const loopback = LOOPBACK_IP_HOST.exec(req.get('host') ?? '');
    if (!loopback) {
      next();
      return;
    }
    res.redirect(308, `${req.protocol}://localhost${loopback[1] ?? ''}${req.originalUrl}`);
  });
}

/**
 * Example Express Rest API endpoints can be defined here.
 * Uncomment and define endpoints as necessary.
 *
 * Example:
 * ```ts
 * app.get('/api/{*splat}', (req, res) => {
 *   // Handle API request
 * });
 * ```
 */

const consoleOrigin = process.env['PUBLIC_CONSOLE_URL'] || 'https://app.agopify.com';
app.use((req, res, next) => {
  if (/^\/(auth|platform|invite|payment|products|shipping|store|get-started|seller|channels|messages|orders|metrics|inventory|coupons|payments|integrations|commerce-integrations|plans|billing|domain|instagram|tracking|team|settings|profile|help|tiktok-live)(\/|$)/.test(req.path)) { res.set('Cache-Control', 'no-store'); res.redirect(302, consoleOrigin + req.originalUrl); return; }
  next();
});
app.get('/healthz', (_req, res) => {
  res.type('text/plain').send('ok');
});

/** Public IDs only; the marketing origin alone receives the platform's pixel configuration. */
app.get('/tracking-config', (req, res) => {
  const host = req.hostname.toLowerCase();
  const marketingHost = process.env['MARKETING_HOST']?.toLowerCase();
  const enabled = Boolean(marketingHost && host === marketingHost);
  res.set('Cache-Control', 'no-store');
  res.json({
    ga4: enabled ? process.env['GA4_MEASUREMENT_ID'] ?? '' : '',
    meta: enabled ? process.env['META_PIXEL_ID'] ?? '' : '',
    capi: enabled && Boolean(process.env['META_CAPI_ACCESS_TOKEN']),
    tiktok: enabled ? process.env['TIKTOK_PIXEL_ID'] ?? '' : '',
  });
});

/**
 * Serve static files from /browser
 */
app.use(
  express.static(browserDistFolder, {
    maxAge: '1y',
    index: false,
    redirect: false,
  }),
);

/**
 * Handle all other requests by rendering the Angular application.
 */
app.use((req, res, next) => {
  angularApp
    .handle(req)
    .then((response) =>
      response ? writeResponseToNodeResponse(response, res) : next(),
    )
    .catch(next);
});

/**
 * Start the server if this module is the main entry point, or it is ran via PM2.
 * The server listens on the port defined by the `PORT` environment variable, or defaults to 4000.
 */
if (isMainModule(import.meta.url) || process.env['pm_id']) {
  const port = process.env['PORT'] || 4000;
  app.listen(port, (error) => {
    if (error) {
      throw error;
    }

    console.log(`Node Express server listening on http://localhost:${port}`);
  });
}

/**
 * Request handler used by the Angular CLI (for dev-server and during build) or Firebase Cloud Functions.
 */
export const reqHandler = createNodeRequestHandler(app);
