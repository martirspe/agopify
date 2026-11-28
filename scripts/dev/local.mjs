import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const root = fileURLToPath(new URL('../../', import.meta.url));
const require = createRequire(import.meta.url);
const target = process.argv[2] || 'all';
const flags = process.argv.slice(3);
const targets = ['api', 'web', 'console', 'store'];
if (target !== 'all' && !targets.includes(target)) throw new Error('Usa all, api, web, console o store.');
const env = {
  ...process.env, NODE_ENV: 'development', APP_ENV: 'development',
  NG_CLI_ANALYTICS: 'false', PUBLIC_CONSOLE_URL: 'http://localhost:4201',
  PORT: '3100', DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/agopify?schema=public',
  CORS_ORIGINS: 'http://localhost:4201', PUBLIC_API_BASE_URL: 'http://localhost:3100/api/v1',
  STOREFRONT_URL_TEMPLATE: 'http://{slug}.localhost:4300',
  STORE_API_URL: 'http://localhost:3100/api/v1', STORE_ALLOWED_HOSTS: 'localhost,*.localhost',
};
// Local infrastructure endpoints override container-only hostnames without rewriting private files.
if (flags.includes('--redis')) env.REDIS_URL = 'redis://localhost:6379/0';
if (flags.includes('--vector')) env.QDRANT_URL = 'http://localhost:6333';
function run(args, cwd = root) {
  const result = spawnSync(process.execPath, args, { cwd, env, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
}
async function checkPorts() {
  for (const name of target === 'all' ? targets : [target]) {
    const port = { api: 3100, web: 4200, console: 4201, store: 4300 }[name];
    await new Promise((accept, reject) => {
      const server = createServer();
      server.once('error', () => reject(new Error(`El puerto ${port} (${name}) está ocupado. Detén la otra app antes de continuar.`)));
      server.listen(port, 'localhost', () => server.close(accept));
    });
  }
}
if (target !== 'all') await checkPorts();
if (target === 'all' || target === 'api') run(['scripts/dev/setup-local.mjs']);
if (target === 'all') {
  const profiles = [];
  if (flags.includes('--redis')) profiles.push('--profile', 'redis');
  if (flags.includes('--vector')) profiles.push('--profile', 'recommendations-vector');
  run(['scripts/dev/docker.mjs', 'infra', ...profiles]);
  await checkPorts();
}
if (target === 'all' || target === 'api') {
  const api = resolve(root, 'apps/api');
  const prisma = require.resolve('prisma/build/index.js', { paths: [api] });
  run([prisma, 'generate'], api);
  run([prisma, 'migrate', 'deploy'], api);
  run(['scripts/data/load-catalog-taxonomy.mjs']);
}
const children = [];
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) {
    if (!child.pid || child.exitCode !== null) continue;
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else child.kill('SIGTERM');
  }
}
process.on('SIGINT', () => stop(130));
process.on('SIGTERM', () => stop(143));
for (const name of target === 'all' ? targets : [target]) {
  const cwd = resolve(root, 'apps', name);
  const cli = require.resolve(name === 'api' ? '@nestjs/cli/bin/nest.js' : '@angular/cli/bin/ng.js', { paths: [cwd] });
  const args = name === 'api' ? ['start', '--watch', '--path', 'tsconfig.watch.json']
    : ['serve', '--host', 'localhost', '--port', name === 'web' ? '4200' : name === 'console' ? '4201' : '4300'];
  const appEnv = { ...env };
  if (name !== 'api') delete appEnv.PORT;
  const child = spawn(process.execPath, [cli, ...args], { cwd, env: appEnv, stdio: ['inherit', 'pipe', 'pipe'] });
  children.push(child);
  for (const [stream, destination] of [[child.stdout, process.stdout], [child.stderr, process.stderr]]) {
    stream.on('data', (data) => destination.write(`[${name}] ${data}`));
  }
  child.on('error', (error) => { console.error(`[${name}] ${error.message}`); stop(1); });
  child.on('exit', (code) => stop(code ?? 1));
}
console.log('Web comercial: http://localhost:4200 | Consola: http://localhost:4201 | API: http://localhost:3100/api/v1 | Tiendas: http://{slug}.localhost:4300');
