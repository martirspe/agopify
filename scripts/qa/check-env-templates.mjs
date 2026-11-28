import { readFileSync } from 'node:fs';

const templates = [
  {
    path: '.env.example',
    required: ['PORT', 'CORS_ORIGINS', 'PUBLIC_API_BASE_URL', 'STOREFRONT_URL_TEMPLATE',
      'DATABASE_URL', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET', 'PAYMENT_CREDENTIALS_KEY',
      'CHANNEL_CREDENTIALS_KEY', 'INTEGRATION_CREDENTIALS_KEY', 'TIKTOK_CREDENTIALS_KEY',
      'META_VERIFY_TOKEN', 'MEDIA_STORAGE', 'UPLOADS_DIR', 'EMAIL_MODE', 'EMAIL_PROVIDER',
      'SALES_ENGINE_MODE'],
  },
  {
    path: '.env.production.example',
    required: ['STORE_BASE_DOMAIN', 'CONSOLE_HOST', 'CERTBOT_EMAIL', 'CLOUDFLARE_API_TOKEN',
      'WEB_PORT', 'POSTGRES_USER', 'POSTGRES_PASSWORD', 'POSTGRES_DB', 'JWT_ACCESS_SECRET',
      'JWT_REFRESH_SECRET', 'PAYMENT_CREDENTIALS_KEY', 'CHANNEL_CREDENTIALS_KEY',
      'INTEGRATION_CREDENTIALS_KEY', 'TIKTOK_CREDENTIALS_KEY', 'META_VERIFY_TOKEN',
      'MEDIA_STORAGE', 'UPLOADS_DIR', 'EMAIL_MODE', 'EMAIL_PROVIDER', 'REDIS_URL',
      'SALES_ENGINE_MODE'],
  },
];
const groups = [
  ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REDIRECT_URI'],
  ['TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET', 'TIKTOK_REDIRECT_URI', 'TIKTOK_CREDENTIALS_KEY'],
  ['PLATFORM_MERCADOPAGO_ACCESS_TOKEN', 'PLATFORM_MERCADOPAGO_PUBLIC_KEY', 'PLATFORM_MERCADOPAGO_WEBHOOK_SECRET'],
  ['TURNSTILE_SITE_KEY', 'TURNSTILE_SECRET_KEY'],
  ['MEDIA_S3_BUCKET', 'MEDIA_CDN_URL', 'AWS_REGION'],
  ['CLOUDFLARE_SAAS_ZONE_ID', 'CLOUDFLARE_SAAS_API_TOKEN', 'CUSTOM_DOMAIN_CNAME_TARGET'],
];
const retired = new Set([
  'CORS_ORIGIN', 'MARKETING_GA4_ID', 'MARKETING_META_PIXEL_ID',
  'MARKETING_META_CAPI_ACCESS_TOKEN', 'MARKETING_META_APP_SECRET',
  'MARKETING_META_GRAPH_VERSION', 'MARKETING_META_CAPI_TEST_EVENT_CODE',
  'MARKETING_TIKTOK_PIXEL_ID',
]);
const sensitive = /(?:_SECRET|_TOKEN|_CREDENTIALS_KEY|POSTGRES_PASSWORD|OPENAI_API_KEY|AWS_ACCESS_KEY_ID|AWS_SECRET_ACCESS_KEY|RESEND_API_KEY)$/;
let failed = false;
for (const { path, required } of templates) {
  const names = new Set();
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*(#\s*)?([A-Z][A-Z0-9_]*)=(.*)$/);
    if (!match) continue;
    const [, comment, name, value] = match;
    if (names.has(name)) { console.error(`${path}: duplicate ${name}`); failed = true; }
    names.add(name);
    if (retired.has(name)) { console.error(`${path}: retired ${name}`); failed = true; }
    if (!comment && sensitive.test(name) && value.trim()) {
      console.error(`${path}: ${name} must be blank in a versioned example`);
      failed = true;
    }
  }
  for (const name of required) {
    if (!names.has(name)) { console.error(`${path}: missing ${name}`); failed = true; }
  }
  for (const group of groups) {
    if (group.some((name) => names.has(name)) && group.some((name) => !names.has(name))) {
      console.error(`${path}: incomplete group ${group.join(', ')}`);
      failed = true;
    }
  }
  if (names.has('APP_ENV') || names.has('NODE_ENV')) {
    console.error(`${path}: execution modes belong to the runner`);
    failed = true;
  }
}
if (failed) process.exitCode = 1;
else console.log('Environment examples have unique, current and complete key groups.');
