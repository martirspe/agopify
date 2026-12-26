import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const mode = process.argv[2] || 'dev';
const flags = process.argv.slice(3);
const local = join(process.env.LOCALAPPDATA || '', 'Programs', 'DockerDesktop', 'resources', 'bin', 'docker.exe');
const docker = process.platform === 'win32' && existsSync(local) ? local : 'docker';
const composeFile = ['compose', '-f', 'docker-compose.dev.yml'];
const keepVolumes = new Set(['agopify_pg', 'agopify_pgdata']);

/** Default stack: postgres + deps (one-shot) + api + web + store. */
const CORE = ['postgres', 'deps', 'api', 'web', 'console', 'store'];

function parseProfiles(argv) {
  const profiles = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--profiles' || arg === '--profile') {
      const value = argv[++i] || '';
      profiles.push(...value.split(',').map((p) => p.trim()).filter(Boolean));
    } else if (arg.startsWith('--profile=')) {
      profiles.push(...arg.slice('--profile='.length).split(',').map((p) => p.trim()).filter(Boolean));
    } else if (arg.startsWith('--profiles=')) {
      profiles.push(...arg.slice('--profiles='.length).split(',').map((p) => p.trim()).filter(Boolean));
    }
  }
  return [...new Set(profiles)];
}

function run(args, { exit = true } = {}) {
  const result = spawnSync(docker, args, { stdio: 'inherit' });
  if (result.error) throw new Error('No se pudo ejecutar Docker Desktop. Revisa su instalación.');
  if (result.status !== 0 && exit) process.exit(result.status || 1);
  return result.status === 0;
}

function list(args) {
  const result = spawnSync(docker, args, { encoding: 'utf8' });
  return result.status === 0 ? result.stdout.split(/\r?\n/).filter(Boolean) : [];
}

function profileArgs(profiles) {
  return profiles.flatMap((p) => ['--profile', p]);
}

if (mode === 'infra') {
  const profiles = parseProfiles(flags);
  const services = ['postgres'];
  if (profiles.includes('redis')) services.push('redis');
  if (profiles.includes('recommendations-vector')) services.push('qdrant');
  run([...composeFile, ...profileArgs(profiles), 'up', '-d', '--wait', ...services]);
  run([...composeFile, '--profile', 'apps', 'stop', 'api', 'web', 'store']);
} else if (mode === 'dev') {
  const setup = spawnSync(process.execPath, ['scripts/dev/setup-local.mjs'], { stdio: 'inherit' });
  if (setup.status) process.exit(setup.status);
  const profiles = parseProfiles(flags).filter((p) => p !== 'store');
  const services = [...CORE];
  if (profiles.includes('redis')) services.push('redis');
  if (profiles.includes('recommendations-vector')) services.push('qdrant');
  run([
    ...composeFile,
    ...profileArgs(['apps', ...profiles]),
    'up',
    '-d',
    '--build',
    '--remove-orphans',
    '--wait',
    ...services,
  ]);
  const lines = [
    'Agopify en Docker (postgres + api + consola + tienda):',
    '  Web      http://localhost:4200',
    '  Consola  http://localhost:4201',
    '  API      http://localhost:3100/api/v1  (Swagger: http://localhost:3100/docs)',
    '  Tiendas  http://{slug}.localhost:4300',
  ];
  if (profiles.includes('redis')) {
    lines.push('  Redis    activo — pon REDIS_URL=redis://redis:6379/0 en apps/api/.env');
  } else {
    lines.push('  Redis    (opcional) npm run dev:redis');
  }
  lines.push('  Logs     npm run docker:logs');
  console.log(lines.join('\n'));
} else if (mode === 'down') run([...composeFile, '--profile', 'apps', '--profile', 'redis', '--profile', 'recommendations-vector', '--profile', 'tests', 'down']);
else if (mode === 'logs') {
  const services = flags.length ? flags : ['postgres', 'redis', 'qdrant'];
  run([...composeFile, 'logs', '-f', '--tail', '200', ...services]);
} else if (mode === 'ps') run([...composeFile, 'ps', '-a']);
else if (mode === 'test' || mode === 'benchmark-inbox') {
  const benchmarkInbox = mode === 'benchmark-inbox';
  const setup = spawnSync(process.execPath, ['scripts/dev/setup-local.mjs'], { stdio: 'inherit' });
  if (setup.error) throw setup.error;
  if (setup.status !== 0) process.exit(setup.status || 1);
  const env = {
    DATABASE_URL: 'postgresql://postgres:postgres@test-postgres:5432/agopify_test?schema=public',
    NODE_ENV: 'test',
    APP_ENV: 'test',
    RUN_ISOLATED_COMMERCE_TESTS: '1',
    MERCADOPAGO_ACCESS_TOKEN: '',
    OPENAI_API_KEY: '',
    REDIS_URL: '',
    MARKETING_SIMULATION_TEST_REDIS_URL: 'redis://test-redis:6379/0',
    MARKETING_WHATSAPP_ENABLED: 'false',
    QDRANT_URL: 'http://qdrant:6333',
    QDRANT_API_KEY: '',
    RUN_AGO_INBOX_BENCHMARK: benchmarkInbox ? '1' : '0',
  };
  const envFlags = Object.entries(env).flatMap(([key, value]) => ['-e', `${key}=${value}`]);
  run([...composeFile, '--profile', 'apps', 'build', 'deps']);
  run([...composeFile, '--profile', 'apps', 'run', '--rm', '--no-deps', 'deps']);
  let passed = false;
  try {
    if (!run([...composeFile, '--profile', 'tests', 'up', '-d', '--wait', 'test-postgres', 'test-qdrant', 'test-redis'], { exit: false })) {
      throw new Error('No se pudo iniciar PostgreSQL de pruebas.');
    }
    const suite = benchmarkInbox
      ? 'npx jest --runInBand --config ./test/jest-e2e.json --runTestsByPath test/sales-engine.e2e-spec.ts --testNamePattern="benchmarks multitenant inbox"'
      : 'npx jest && npx jest --runInBand --config ./test/jest-e2e.json';
    passed = run([...composeFile, '--profile', 'apps', 'run', '--rm', '--no-deps', ...envFlags, 'test-api', 'sh', '-c',
      `npx prisma migrate deploy && node ../../scripts/data/load-catalog-taxonomy.mjs && ${suite}`], { exit: false });
  } finally {
    run([...composeFile, '--profile', 'tests', 'rm', '--stop', '--force', 'test-postgres', 'test-qdrant'], { exit: false });
  }
  if (!passed) process.exit(1);
} else if (mode === 'clean-legacy') {
  const volumes = list(['volume', 'ls', '-q', '--filter', 'label=com.docker.compose.project=agopify-dev'])
    .filter((volume) => !keepVolumes.has(volume));
  if (volumes.length) {
    console.log(`Eliminando volúmenes sin uso: ${volumes.join(', ')}`);
    run(['volume', 'rm', ...volumes], { exit: false });
  }
  run(['image', 'prune', '-f'], { exit: false });
  console.log('Listo. Solo queda el stack de desarrollo (agopify-dev).');
} else {
  throw new Error('Modo no reconocido. Usa infra, dev, down, logs, ps, test, benchmark-inbox o clean-legacy.');
}
