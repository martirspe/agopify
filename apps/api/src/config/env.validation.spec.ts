import 'reflect-metadata';
import { validateEnv } from './env.validation';

const BASE = {
  DATABASE_URL: 'postgresql://localhost/test',
  JWT_ACCESS_SECRET: 'a'.repeat(32),
  JWT_REFRESH_SECRET: 'b'.repeat(32),
};

describe('environment modes', () => {
  it('accepts only boolean strings for the Ago Marketing assistance switch', () => {
    expect(() => validateEnv({ ...BASE, MARKETING_AGO_ASSISTANCE_ENABLED: 'false' })).not.toThrow();
    expect(() => validateEnv({ ...BASE, MARKETING_AGO_ASSISTANCE_ENABLED: 'other' })).toThrow(/MARKETING_AGO_ASSISTANCE_ENABLED/);
  });
  it('rejects retired names even when the canonical key is also present, without exposing values', () => {
    expect(() => validateEnv({ ...BASE, CORS_ORIGINS: 'https://example.test', CORS_ORIGIN: 'private-sentinel' }))
      .toThrow('Retired environment variable names: CORS_ORIGIN');
    try {
      validateEnv({ ...BASE, MARKETING_GA4_ID: 'private-sentinel' });
    } catch (error) {
      expect(String(error)).not.toContain('private-sentinel');
    }
  });
  it('accepts staging with the production runtime mode', () => {
    expect(() => validateEnv({ ...BASE, APP_ENV: 'staging', NODE_ENV: 'production' })).not.toThrow();
  });

  it('rejects incompatible and invalid modes without exposing configuration values', () => {
    expect(() => validateEnv({ ...BASE, APP_ENV: 'production', NODE_ENV: 'development' }))
      .toThrow('APP_ENV and NODE_ENV specify incompatible modes');
    expect(() => validateEnv({ ...BASE, APP_ENV: 'synthetic-invalid-mode' }))
      .toThrow(/APP_ENV/);
  });
});

describe('validateEnv AWS settings', () => {
  it('requires complete OAuth settings and a production callback on the console origin', () => {
    expect(() => validateEnv({ ...BASE, GOOGLE_CLIENT_ID: 'synthetic.apps.googleusercontent.com' })).toThrow(/requires/);
    const google = { ...BASE, GOOGLE_CLIENT_ID: 'synthetic.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 'synthetic', GOOGLE_REDIRECT_URI: 'https://app.example.test/api/v1/auth/google/callback', CORS_ORIGINS: 'https://app.example.test', NODE_ENV: 'production' };
    expect(() => validateEnv(google)).not.toThrow();
    expect(() => validateEnv({ ...google, GOOGLE_REDIRECT_URI: 'https://api.example.test/api/v1/auth/google/callback' })).toThrow(/console origin/);
    expect(() => validateEnv({ ...google, GOOGLE_REDIRECT_URI: 'https://app.example.test/api/v1/auth/google/callback?redirect=elsewhere' })).toThrow(/without query/);
  });
  it('requires complete server configuration for Embedded Signup and never echoes invalid key values', () => {
    expect(() => validateEnv({ ...BASE, META_APP_ID: '', META_WHATSAPP_CONFIG_ID: '', CHANNEL_CREDENTIALS_KEY: '' })).not.toThrow();
    expect(() => validateEnv({ ...BASE, META_WHATSAPP_CONFIG_ID: '123456' })).toThrow(/WhatsApp Embedded Signup requires/);
    const meta = { ...BASE, META_APP_ID: '123456', META_WHATSAPP_CONFIG_ID: '234567', META_APP_SECRET: 'synthetic-secret', META_VERIFY_TOKEN: 'synthetic-verify', CHANNEL_CREDENTIALS_KEY: 'ab'.repeat(32), PUBLIC_API_BASE_URL: 'https://example.test/api/v1' };
    expect(() => validateEnv(meta)).not.toThrow();
    expect(() => validateEnv({ ...meta, PUBLIC_API_BASE_URL: 'http://example.test' })).toThrow(/HTTPS/);
    expect(() => validateEnv({ ...meta, CHANNEL_CREDENTIALS_KEY: 'synthetic-invalid-sensitive-value' })).toThrow(
      /CHANNEL_CREDENTIALS_KEY/,
    );
    try {
      validateEnv({ ...meta, CHANNEL_CREDENTIALS_KEY: 'synthetic-invalid-sensitive-value' });
    } catch (error) {
      expect(String(error)).not.toContain('synthetic-invalid-sensitive-value');
    }
  });
  it('validates private conversion infrastructure without echoing credentials', () => {
    expect(() => validateEnv({ ...BASE, REDIS_URL: 'redis://redis:6379/0', QDRANT_URL: 'http://qdrant:6333', RECOVERY_EMAIL_FROM: 'recovery@example.test' })).not.toThrow();
    expect(() => validateEnv({ ...BASE, REDIS_URL: 'redis://user:fake-credential@redis/not-a-number' })).toThrow('REDIS_URL must be');
    expect(() => validateEnv({ ...BASE, QDRANT_URL: 'https://user:fake-credential@example.test' })).toThrow(/QDRANT_URL/);
  });
  it('keeps local storage and preview email working with no AWS settings', () => {
    expect(() => validateEnv(BASE)).not.toThrow();
  });

  it('requires bucket, region and an https CDN URL for S3 media', () => {
    expect(() => validateEnv({ ...BASE, MEDIA_STORAGE: 's3' })).toThrow(/MEDIA_S3_BUCKET/);
    expect(() =>
      validateEnv({
        ...BASE,
        MEDIA_STORAGE: 's3',
        AWS_REGION: 'us-east-1',
        MEDIA_S3_BUCKET: 'agopify-media',
        MEDIA_CDN_URL: 'http://cdn.example.pe',
      }),
    ).toThrow(/MEDIA_CDN_URL/);
    const s3 = { ...BASE, MEDIA_STORAGE: 's3', AWS_REGION: 'us-east-1', MEDIA_S3_BUCKET: 'agopify-media' };
    for (const url of [
      'https://d111111abcdef8.cloudfront.net',
      'https://d111111abcdef8.cloudfront.net/',
      'https://media.example.pe',
    ]) {
      expect(() => validateEnv({ ...s3, MEDIA_CDN_URL: url })).not.toThrow();
    }
  });

  it('rejects S3 endpoints and paths as CDN URL so the bucket never has to be public', () => {
    const s3 = { ...BASE, MEDIA_STORAGE: 's3', AWS_REGION: 'us-east-1', MEDIA_S3_BUCKET: 'agopify-media' };
    for (const url of [
      'https://agopify-media.s3.us-east-1.amazonaws.com',
      'https://s3.amazonaws.com/agopify-media',
      'https://d111111abcdef8.cloudfront.net/media',
    ]) {
      expect(() => validateEnv({ ...s3, MEDIA_CDN_URL: url })).toThrow(/MEDIA_CDN_URL/);
    }
  });

  it('requires a sender and a region before sending live email through SES', () => {
    expect(() => validateEnv({ ...BASE, EMAIL_MODE: 'live' })).toThrow(/EMAIL_FROM/);
    expect(() => validateEnv({ ...BASE, EMAIL_MODE: 'live', EMAIL_FROM: 'pedidos@example.pe' })).toThrow(
      /AWS_REGION/,
    );
    expect(() =>
      validateEnv({
        ...BASE,
        EMAIL_MODE: 'live',
        EMAIL_FROM: 'Tienda <pedidos@example.pe>',
        SES_REGION: 'sa-east-1',
      }),
    ).not.toThrow();
  });

  it('requires the API key when Resend is the provider', () => {
    expect(() =>
      validateEnv({ ...BASE, EMAIL_MODE: 'live', EMAIL_PROVIDER: 'resend', EMAIL_FROM: 'pedidos@example.pe' }),
    ).toThrow(/RESEND_API_KEY/);
  });
});

describe('validateEnv Turnstile settings', () => {
  const SITE = '0x4AAAAAAAexampleSiteKey';
  const SECRET = '0x4AAAAAAAexampleSecretKey_0123456789';

  it('needs both keys or neither', () => {
    expect(() => validateEnv({ ...BASE, TURNSTILE_SITE_KEY: SITE })).toThrow(/TURNSTILE_SECRET_KEY/);
    expect(() => validateEnv({ ...BASE, TURNSTILE_SECRET_KEY: SECRET })).toThrow(/TURNSTILE_SITE_KEY/);
    expect(() => validateEnv({ ...BASE, TURNSTILE_SITE_KEY: SITE, TURNSTILE_SECRET_KEY: SECRET })).not.toThrow();
  });

  it('allows Cloudflare test keys in development but never in production', () => {
    const test = {
      ...BASE,
      TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
      TURNSTILE_SECRET_KEY: '1x0000000000000000000000000000000AA',
    };
    expect(() => validateEnv({ ...test, NODE_ENV: 'development' })).not.toThrow();
    expect(() => validateEnv({ ...test, NODE_ENV: 'production' })).toThrow(/test key/);
  });
});
