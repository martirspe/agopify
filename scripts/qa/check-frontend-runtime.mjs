import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';

/** Exercise built frontends over HTTP, without database access or a browser session. */
async function freePort() {
  const server = createServer();
  server.listen(0, 'localhost');
  await once(server, 'listening');
  const address = server.address();
  assert(address && typeof address === 'object');
  await new Promise(resolve => server.close(resolve));
  return address.port;
}

const webPort = await freePort();
let consolePort = await freePort();
while (consolePort === webPort) consolePort = await freePort();
const origins = { web: `http://localhost:${webPort}`, console: `http://localhost:${consolePort}` };
const children = [];
try {
  for (const [app, port] of [['web', webPort], ['console', consolePort]]) {
    const child = spawn(process.execPath, [`apps/${app}/dist/${app}/server/server.mjs`], {
      env: { ...process.env, NODE_ENV: 'production', PORT: String(port), NG_ALLOWED_HOSTS: 'localhost', MARKETING_HOST: 'example.test', PUBLIC_CONSOLE_URL: origins.console },
      stdio: 'ignore', windowsHide: true,
    });
    children.push(child);
    let ready = false;
    for (let attempt = 0; attempt < 100; attempt++) {
      if (child.exitCode !== null) throw new Error(`${app} exited before becoming healthy`);
      try { ready = (await fetch(`${origins[app]}/healthz`)).ok; } catch { /* Wait for its own listener. */ }
      if (ready) break;
      await delay(100);
    }
    assert(ready, `${app} health timed out`);
  }
  const marketing = await fetch(origins.web);
  assert.equal(marketing.status, 200);
  assert.match(await marketing.text(), /https:\/\/app\.agopify\.com\/auth\/register/);
  const redirect = await fetch(`${origins.web}/auth/verify-email?token=fixture-only`, { redirect: 'manual' });
  assert.equal(redirect.status, 302);
  assert.equal(redirect.headers.get('location'), `${origins.console}/auth/verify-email?token=fixture-only`);
  const login = await fetch(`${origins.console}/platform/login`);
  assert.equal(login.status, 200);
  assert.match(login.headers.get('x-robots-tag') ?? '', /noindex/);
  assert.match(login.headers.get('cache-control') ?? '', /no-store/);
  const robots = await fetch(`${origins.console}/robots.txt`);
  assert.match(await robots.text(), /Disallow: \//);
  console.log('Frontend HTTP runtime verified: marketing, console, private redirect, noindex and session-page cache policy.');
} finally {
  for (const child of children) child.kill();
}
