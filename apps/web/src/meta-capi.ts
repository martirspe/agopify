import { isIP } from 'node:net';
import { createHmac } from 'node:crypto';
import express, { type Express, type Request } from 'express';

type EventName = 'PageView' | 'Contact' | 'SignupIntent';
type EventInput = { event_name: EventName; event_id: string; path: string };
const CONSENT_COOKIE = 'agopify-site-consent-v1';
const PUBLIC_PATHS = new Set(['/', '/legal', '/terminos', '/privacidad', '/cookies', '/planes-pagos-y-reembolsos', '/tratamiento-de-datos', '/uso-aceptable']);
const EVENT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const META_COOKIE = /^fb\.1\.\d{10,16}\.[A-Za-z0-9_-]{1,200}$/;

function cookie(req: Request, name: string): string | null {
  const raw = req.get('cookie')?.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  if (!raw) return null;
  try { return decodeURIComponent(raw.slice(name.length + 1)); } catch { return null; }
}

export function hasAdvertisingConsent(req: Request): boolean {
  try {
    const choice: unknown = JSON.parse(cookie(req, CONSENT_COOKIE) ?? 'null');
    return Boolean(choice && typeof choice === 'object' && 'advertising' in choice && choice.advertising === true);
  } catch { return false; }
}

export function authorizedOrigin(req: Request, marketingHost: string): boolean {
  return req.hostname.toLowerCase() === marketingHost &&
    req.get('origin') === `https://${marketingHost}` &&
    (!req.get('sec-fetch-site') || req.get('sec-fetch-site') === 'same-origin');
}

export function parseEvent(body: unknown): EventInput | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const value = body as Record<string, unknown>;
  if (Object.keys(value).sort().join(',') !== 'event_id,event_name,path') return null;
  const name = value['event_name'];
  const id = value['event_id'];
  const path = value['path'];
  if (name !== 'PageView' && name !== 'Contact' && name !== 'SignupIntent') return null;
  if (typeof id !== 'string' || !EVENT_ID.test(id)) return null;
  if (typeof path !== 'string' || !PUBLIC_PATHS.has(path)) return null;
  if (name === 'SignupIntent' && path !== '/') return null;
  return { event_name: name, event_id: id, path };
}

export function metaPayload(req: Request, event: EventInput, marketingHost: string) {
  const userData: Record<string, string> = {
    client_user_agent: (req.get('user-agent') ?? '').slice(0, 512),
  };
  if (req.ip && isIP(req.ip)) userData['client_ip_address'] = req.ip;
  for (const name of ['_fbp', '_fbc'] as const) {
    const value = cookie(req, name);
    if (value && META_COOKIE.test(value)) userData[name.slice(1)] = value;
  }
  return {
    event_name: event.event_name,
    event_time: Math.floor(Date.now() / 1000),
    event_id: event.event_id,
    action_source: 'website',
    event_source_url: `https://${marketingHost}${event.path}`,
    user_data: userData,
  };
}

export function graphRequest(pixelId: string, token: string, version: string, data: ReturnType<typeof metaPayload>, testCode?: string, appSecret?: string) {
  const form = new URLSearchParams({ access_token: token, data: JSON.stringify([data]) });
  if (testCode) form.set('test_event_code', testCode);
  if (appSecret) form.set('appsecret_proof', createHmac('sha256', appSecret).update(token).digest('hex'));
  return { url: `https://graph.facebook.com/${version}/${pixelId}/events`, form };
}

/** The web server owns the platform pixel; buyer-store pixels never use this endpoint. */
export function registerMetaCapi(app: Express): void {
  app.set('trust proxy', ['loopback', 'linklocal', 'uniquelocal']);
  app.post('/tracking/meta-capi', express.json({ limit: '2kb', strict: true }), async (req, res) => {
    const marketingHost = process.env['MARKETING_HOST']?.toLowerCase();
    const pixelId = process.env['MARKETING_META_PIXEL_ID'];
    const token = process.env['MARKETING_META_CAPI_ACCESS_TOKEN'];
    if (!marketingHost || !authorizedOrigin(req, marketingHost)) {
      res.sendStatus(403); return;
    }
    if (!hasAdvertisingConsent(req) || !pixelId || !token) { res.sendStatus(204); return; }
    if (!/^\d{10,20}$/.test(pixelId)) { res.sendStatus(503); return; }
    const event = parseEvent(req.body);
    if (!event || !req.get('user-agent')) { res.sendStatus(400); return; }
    const version = process.env['MARKETING_META_GRAPH_VERSION'] ?? 'v26.0';
    if (!/^v\d{1,2}\.0$/.test(version)) { res.sendStatus(503); return; }
    const data = metaPayload(req, event, marketingHost);
    const { url, form } = graphRequest(pixelId, token, version, data,
      process.env['MARKETING_META_CAPI_TEST_EVENT_CODE'], process.env['MARKETING_META_APP_SECRET']);
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form,
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) {
        console.warn('Meta CAPI delivery failed', { status: response.status, event: event.event_name });
        res.sendStatus(502); return;
      }
      const result = await response.json() as { events_received?: number };
      if (result.events_received !== 1) {
        console.warn('Meta CAPI accepted no events', { event: event.event_name });
        res.sendStatus(502); return;
      }
      res.sendStatus(204);
    } catch {
      console.warn('Meta CAPI delivery unavailable', { event: event.event_name });
      res.sendStatus(502);
    }
  });
}
