import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHmac } from 'node:crypto';
import { authorizedOrigin, graphRequest, hasAdvertisingConsent, metaPayload, parseEvent } from '../src/meta-capi.ts';

const event = { event_name: 'PageView', event_id: '123e4567-e89b-42d3-a456-426614174000', path: '/privacidad' };
const request = (values = {}) => {
  const headers = {
    origin: 'https://agopify.com',
    'sec-fetch-site': 'same-origin',
    'user-agent': 'Browser/1.0',
    cookie: `agopify-site-consent-v1=${encodeURIComponent(JSON.stringify({ analytics: false, advertising: true }))}; _fbp=fb.1.1700000000000.123456789; _fbc=fb.1.1700000000000.click_id`,
    ...values.headers,
  };
  return { hostname: values.hostname ?? 'agopify.com', ip: values.ip ?? '203.0.113.10', get: (name) => headers[name.toLowerCase()] };
};

test('rejects cross-origin requests and missing advertising consent', () => {
  assert.equal(authorizedOrigin(request(), 'agopify.com'), true);
  assert.equal(authorizedOrigin(request({ headers: { origin: 'https://other.test' } }), 'agopify.com'), false);
  assert.equal(authorizedOrigin(request({ headers: { 'sec-fetch-site': 'cross-site' } }), 'agopify.com'), false);
  assert.equal(authorizedOrigin(request({ hostname: 'app.agopify.com' }), 'agopify.com'), false);
  assert.equal(hasAdvertisingConsent(request()), true);
  assert.equal(hasAdvertisingConsent(request({ headers: { cookie: 'agopify-site-consent-v1=%7B%22advertising%22%3Afalse%7D' } })), false);
  assert.equal(hasAdvertisingConsent(request({ headers: { cookie: '' } })), false);
});

test('accepts only public, non-payment events with UUIDs and no extra fields', () => {
  assert.deepEqual(parseEvent(event), event);
  assert.equal(parseEvent({ ...event, event_name: 'Purchase' }), null);
  assert.equal(parseEvent({ ...event, path: '/auth/register' }), null);
  assert.equal(parseEvent({ ...event, event_id: 'arbitrary' }), null);
  assert.equal(parseEvent({ ...event, email: 'person@example.test' }), null);
  assert.equal(parseEvent({ ...event, event_name: 'SignupIntent' }), null);
});

test('builds a minimal Meta event with the same deduplication ID and keeps the token out of the URL', () => {
  const payload = metaPayload(request(), event, 'agopify.com');
  assert.equal(payload.event_id, event.event_id);
  assert.equal(payload.action_source, 'website');
  assert.equal(payload.event_source_url, 'https://agopify.com/privacidad');
  assert.deepEqual(payload.user_data, {
    client_user_agent: 'Browser/1.0',
    client_ip_address: '203.0.113.10',
    fbp: 'fb.1.1700000000000.123456789',
    fbc: 'fb.1.1700000000000.click_id',
  });
  const outgoing = graphRequest('123456789012345', 'secret-test-token', 'v26.0', payload, 'TEST123', 'test-app-secret');
  assert.equal(outgoing.url, 'https://graph.facebook.com/v26.0/123456789012345/events');
  assert.equal(outgoing.url.includes('secret-test-token'), false);
  assert.equal(outgoing.form.get('access_token'), 'secret-test-token');
  assert.equal(outgoing.form.get('test_event_code'), 'TEST123');
  assert.equal(outgoing.form.get('appsecret_proof'), createHmac('sha256', 'test-app-secret').update('secret-test-token').digest('hex'));
  assert.deepEqual(JSON.parse(outgoing.form.get('data')), [payload]);
});
