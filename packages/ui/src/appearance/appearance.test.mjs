import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('./appearance.js', import.meta.url), 'utf8');

function load({ hostname = 'app.agopify.com', cookie = '', stored = null, dark = true, storageBlocked = false } = {}) {
  const window = new EventTarget();
  const media = Object.assign(new EventTarget(), { matches: dark });
  const document = Object.assign(new EventTarget(), { cookie, documentElement: { dataset: {} } });
  window.matchMedia = () => media;

  runInNewContext(source, {
    window, document, Event, location: { hostname, protocol: 'https:' },
    localStorage: {
      getItem() {
        if (storageBlocked) throw Error('Storage blocked');
        return stored;
      },
      setItem(_key, value) {
        if (storageBlocked) throw Error('Storage blocked');
        stored = value;
      },
    },
  });

  return { window, document, media, state: document.documentElement.dataset };
}

test('reads the cookie shared between the web and the console before Angular starts', () => {
  const { state } = load({ cookie: 'agopify-appearance=light', stored: 'dark', dark: true });
  assert.equal(state.appearance, 'light');
  assert.equal(state.theme, 'light');
});

test('follows live system changes until an explicit mode is chosen', () => {
  const { window, media, document, state } = load({ storageBlocked: true });
  assert.equal(state.theme, 'dark');
  media.matches = false;
  media.dispatchEvent(new Event('change'));
  assert.equal(state.theme, 'light');
  window.dispatchEvent(new CustomEvent('agopify:set-appearance', { detail: 'dark' }));
  assert.equal(state.theme, 'dark');
  assert.match(document.cookie, /; Domain=agopify\.com; Secure$/);
  window.dispatchEvent(new CustomEvent('agopify:set-appearance', { detail: 'invalid' }));
  assert.equal(state.appearance, 'dark');
});

test('refreshes a sibling origin preference on focus and scopes local cookies to the host', () => {
  const { window, document, state } = load({ hostname: 'localhost', cookie: 'agopify-appearance=invalid', stored: 'light' });
  assert.equal(state.theme, 'light');
  document.cookie = 'agopify-appearance=dark';
  window.dispatchEvent(new Event('focus'));
  assert.equal(state.theme, 'dark');
  window.dispatchEvent(new CustomEvent('agopify:set-appearance', { detail: 'system' }));
  assert.doesNotMatch(document.cookie, /Domain=/);
});
