import { randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';

const target = 'apps/api/.env';
const examplePath = '.env.example';
const generators = {
  JWT_ACCESS_SECRET: () => randomBytes(48).toString('base64url'),
  JWT_REFRESH_SECRET: () => randomBytes(48).toString('base64url'),
  META_VERIFY_TOKEN: () => randomBytes(48).toString('base64url'),
  PAYMENT_CREDENTIALS_KEY: () => randomBytes(32).toString('hex'),
  TIKTOK_CREDENTIALS_KEY: () => randomBytes(32).toString('hex'),
  // Encrypts WhatsApp customer tokens for both Meta signup and customer-owned apps.
  CHANNEL_CREDENTIALS_KEY: () => randomBytes(32).toString('hex'),
  // Encrypts Magento / WooCommerce / future commerce connector credentials.
  INTEGRATION_CREDENTIALS_KEY: () => randomBytes(32).toString('hex'),
};

function presentKeys(text) {
  return new Set(
    text
      .split(/\r?\n/)
      .map((line) => line.split('=')[0].trim())
      .filter((key) => /^[A-Z][A-Z0-9_]*$/.test(key)),
  );
}

if (!existsSync(target)) {
  const lines = readFileSync(examplePath, 'utf8')
    .split(/\r?\n/)
    .map((line) => {
      const key = line.split('=')[0];
      return generators[key] ? `${key}=${generators[key]()}` : line;
    });
  writeFileSync(target, lines.join('\n'), { mode: 0o600 });
  console.log(`Creado ${target} con secretos aleatorios para desarrollo.`);
}

let current = readFileSync(target, 'utf8');
for (const [key, generate] of Object.entries(generators)) {
  if (!new RegExp(`^${key}=$`, 'm').test(current)) continue;
  current = current.replace(new RegExp(`^${key}=$`, 'm'), `${key}=${generate()}`);
}
if (current !== readFileSync(target, 'utf8')) {
  writeFileSync(target, current, { mode: 0o600 });
  console.log(`Completadas las claves de desarrollo vacías en ${target}.`);
}
const present = presentKeys(current);

// Secrets added after the file was created are appended, never overwritten.
const missingSecrets = Object.keys(generators).filter((key) => !present.has(key));
if (missingSecrets.length) {
  appendFileSync(
    target,
    `\n${missingSecrets.map((key) => `${key}=${generators[key]()}`).join('\n')}\n`,
  );
  console.log(`Añadido a ${target}: ${missingSecrets.join(', ')}.`);
}

// Append only active non-secret defaults; optional features stay in the example.
const exampleLines = readFileSync(examplePath, 'utf8').split(/\r?\n/);
const currentAfter = readFileSync(target, 'utf8');
const presentAfter = presentKeys(currentAfter);
const toAppend = [];
for (const line of exampleLines) {
  const active = line.match(/^\s*([A-Z][A-Z0-9_]*)=(.*)$/);
  const key = active?.[1];
  if (!key || presentAfter.has(key) || generators[key]) continue;
  toAppend.push(`${key}=${active[2]}`);
  presentAfter.add(key);
}
if (toAppend.length) {
  appendFileSync(target, `\n# Completado desde .env.example\n${toAppend.join('\n')}\n`);
  console.log(`Completadas ${toAppend.length} claves nuevas en ${target} desde ${examplePath}.`);
}
