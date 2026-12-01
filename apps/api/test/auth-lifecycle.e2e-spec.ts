import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { randomBytes } from 'crypto';
import { AppModule } from '../src/app.module';
import { AuthEmailService } from '../src/auth/auth-email.service';
import { hashAuthToken } from '../src/auth/auth-actions.service';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Business auth lifecycle (isolated database)', () => {
  let app: NestFastifyApplication;
  let prisma: PrismaService;
  let origin: string;
  const run = randomBytes(6).toString('hex');
  const email = `auth-${run}@example.test`;
  const otherEmail = `auth-other-${run}@example.test`;
  const users: string[] = [];
  const tenants: string[] = [];
  const deliveries: Array<{ to: string; purpose: string; token: string }> = [];
  const mail = { available: true, passwordChanged: jest.fn().mockResolvedValue(true), send: jest.fn(async (to: string, purpose: string, token: string) => { deliveries.push({ to, purpose, token }); }) };
  const browser = () => ({ origin, 'x-requested-with': 'AgopifyConsole' });
  const password = 'initial-password-123';
  const cookieOf = (response: { cookies: Array<{ name: string; value: string }> }) => response.cookies.find((c) => c.name === 'agopify_refresh')?.value ?? '';
  const authHeaders = (token: string) => ({ ...browser(), authorization: `Bearer ${token}` });
  const login = async (account = email, secret = password) => {
    const response = await app.inject({ method: 'POST', url: '/api/v1/auth/login', headers: browser(), payload: { email: account, password: secret } });
    expect(response.statusCode).toBe(201);
    return { token: response.json<{ accessToken: string }>().accessToken, cookie: cookieOf(response) };
  };

  beforeAll(async () => {
    if (!process.env.DATABASE_URL?.includes('/agopify_test')) throw new Error('Use the isolated agopify_test database');
    const module = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(AuthEmailService).useValue(mail).compile();
    app = module.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    prisma = app.get(PrismaService);
    origin = app.get(ConfigService).get<string>('CORS_ORIGINS', 'http://localhost:4200').split(',')[0].trim();
  });
  afterAll(async () => {
    if (prisma) {
      await prisma.tenant.deleteMany({ where: { id: { in: tenants } } });
      await prisma.user.deleteMany({ where: { id: { in: users } } });
    }
    await app?.close();
  });

  it('creates browser sessions without returning refresh secrets and preserves legacy API clients', async () => {
    for (const account of [email, otherEmail]) {
      const response = await app.inject({ method: 'POST', url: '/api/v1/auth/register', headers: browser(), payload: { email: account.toUpperCase(), password, fullName: 'Auth Test', businessName: `Auth ${run}`, acceptTerms: true } });
      expect(response.statusCode).toBe(201);
      const body = response.json<{ user: { id: string }; tenantId: string; refreshToken?: string }>();
      users.push(body.user.id); tenants.push(body.tenantId);
      const tenant = await prisma.tenant.findUniqueOrThrow({ where: { id: body.tenantId } });
      expect(tenant).toMatchObject({ planTier: 'START', planTrial: true });
      expect(Math.abs((tenant.planExpiresAt?.getTime() ?? 0) - (Date.now() + 7 * 86_400_000))).toBeLessThan(60_000);
      expect(body.refreshToken).toBeUndefined();
      expect(response.headers['cache-control']).toBe('no-store');
      expect(String(response.headers['set-cookie'])).toContain('HttpOnly');
      const stored = await prisma.refreshToken.findUnique({ where: { tokenHash: hashAuthToken(cookieOf(response)) } });
      expect(stored?.platform).toBe(false);
      expect(stored?.sessionId).toBeTruthy();
    }
    const legacy = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email, password } });
    expect(legacy.json().refreshToken).toMatch(/^[a-f0-9]{96}$/);
  });

  it('rejects cross-origin refresh and leaves its valid session unchanged', async () => {
    const session = await login();
    const response = await app.inject({ method: 'POST', url: '/api/v1/auth/refresh', headers: { ...browser(), origin: 'https://sibling.example.test', cookie: `agopify_refresh=${session.cookie}` }, payload: {} });
    expect(response.statusCode).toBe(403);
    const valid = await app.inject({ method: 'GET', url: '/api/v1/account/me', headers: authHeaders(session.token) });
    expect(valid.statusCode).toBe(200);
  });

  it('rotates atomically and revokes a session family when an old refresh token is replayed', async () => {
    const session = await login();
    const response = await app.inject({ method: 'POST', url: '/api/v1/auth/refresh', headers: { ...browser(), cookie: `agopify_refresh=${session.cookie}` }, payload: {} });
    expect(response.statusCode).toBe(201);
    expect(cookieOf(response)).not.toBe(session.cookie);
    const replay = await app.inject({ method: 'POST', url: '/api/v1/auth/refresh', headers: { ...browser(), cookie: `agopify_refresh=${session.cookie}` }, payload: {} });
    expect(replay.statusCode).toBe(401);
    const denied = await app.inject({ method: 'GET', url: '/api/v1/account/me', headers: authHeaders(response.json().accessToken) });
    expect(denied.statusCode).toBe(401);
  });

  it('verifies email once and rejects cross-purpose or expired links', async () => {
    const verification = deliveries.find((d) => d.to === email && d.purpose === 'verify')!;
    const wrong = await app.inject({ method: 'POST', url: '/api/v1/auth/reset-password', payload: { token: verification.token, password: 'new-password-123' } });
    expect(wrong.statusCode).toBe(400);
    const response = await app.inject({ method: 'POST', url: '/api/v1/auth/verify-email', payload: { token: verification.token } });
    expect(response.statusCode).toBe(200);
    expect((await prisma.user.findUniqueOrThrow({ where: { email } })).emailVerifiedAt).not.toBeNull();
    expect((await app.inject({ method: 'POST', url: '/api/v1/auth/verify-email', payload: { token: verification.token } })).statusCode).toBe(400);
    const expired = 'e'.repeat(96);
    await prisma.authAction.create({ data: { userId: users[0], purpose: 'reset', tokenHash: hashAuthToken(expired), expiresAt: new Date(0), createdAt: new Date(0) } });
    expect((await app.inject({ method: 'POST', url: '/api/v1/auth/reset-password', payload: { token: expired, password: 'new-password-123' } })).statusCode).toBe(400);
  });

  it('returns the same recovery response for unknown accounts and throttles mail per user', async () => {
    const known = await app.inject({ method: 'POST', url: '/api/v1/auth/forgot-password', payload: { email } });
    const unknown = await app.inject({ method: 'POST', url: '/api/v1/auth/forgot-password', payload: { email: `absent-${run}@example.test` } });
    expect(known.statusCode).toBe(200); expect(unknown.json()).toEqual(known.json());
    await app.inject({ method: 'POST', url: '/api/v1/auth/forgot-password', payload: { email } });
    expect(deliveries.filter((d) => d.to === email && d.purpose === 'reset')).toHaveLength(1);
  });

  it('accepts a reset only once under concurrency and immediately denies existing access tokens', async () => {
    const old = await login();
    const reset = deliveries.find((d) => d.to === email && d.purpose === 'reset')!;
    const attempt = () => app.inject({ method: 'POST', url: '/api/v1/auth/reset-password', payload: { token: reset.token, password: 'replacement-password-123' } });
    const responses = await Promise.all([attempt(), attempt()]);
    expect(responses.map((r) => r.statusCode).sort()).toEqual([200, 400]);
    expect((await app.inject({ method: 'GET', url: '/api/v1/account/me', headers: authHeaders(old.token) })).statusCode).toBe(401);
    expect((await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email, password } })).statusCode).toBe(401);
    await login(email, 'replacement-password-123');
  });

  it('cannot revoke another account session and identifies the current device without exposing hashes', async () => {
    const session = await login(email, 'replacement-password-123');
    const other = await login(otherEmail);
    const list = await app.inject({ method: 'GET', url: '/api/v1/account/sessions', headers: authHeaders(other.token) });
    expect(list.json()[0].current).toBe(true);
    expect(JSON.stringify(list.json())).not.toContain('tokenHash');
    const id = list.json()[0].sessionId;
    const attack = await app.inject({ method: 'DELETE', url: `/api/v1/account/sessions/${id}`, headers: authHeaders(session.token) });
    expect(attack.json().revokedSessions).toBe(0);
    expect((await app.inject({ method: 'GET', url: '/api/v1/account/me', headers: authHeaders(other.token) })).statusCode).toBe(200);
  });

  it('closes the whole session on logout, including its existing access token', async () => {
    const session = await login(otherEmail);
    expect((await app.inject({ method: 'POST', url: '/api/v1/auth/logout', headers: { ...browser(), cookie: `agopify_refresh=${session.cookie}` }, payload: {} })).statusCode).toBe(204);
    expect((await app.inject({ method: 'GET', url: '/api/v1/account/me', headers: authHeaders(session.token) })).statusCode).toBe(401);
  });
});
