import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { randomBytes } from 'crypto';
import { AppModule } from '../src/app.module';
import { AuthService } from '../src/auth/auth.service';
import { AuthEmailService } from '../src/auth/auth-email.service';
import { hashAuthToken } from '../src/auth/auth-actions.service';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Passwordless business access (isolated database)', () => {
  let app: NestFastifyApplication;
  let prisma: PrismaService;
  let origin: string;
  const run = randomBytes(5).toString('hex');
  const emails: string[] = [];
  const tenantIds: string[] = [];
  const deliveries: Array<{ to: string; purpose: string; code: string }> = [];
  const mail = { available: true, send: jest.fn().mockResolvedValue(undefined), sendCode: jest.fn(async (to: string, purpose: string, code: string) => { deliveries.push({ to, purpose, code }); }) };
  const headers = () => ({ origin, 'x-requested-with': 'AgopifyConsole' });
  const address = (name: string) => { const value = `${name}-${run}@example.test`; emails.push(value); return value; };
  const request = async (email: string) => app.inject({ method: 'POST', url: '/api/v1/auth/login-code/request', headers: headers(), payload: { email } });
  const verify = async (challengeId: string, code: string, path = 'login-code') => app.inject({ method: 'POST', url: `/api/v1/auth/${path}/verify`, headers: headers(), payload: { challengeId, code } });
  const create = async (name: string) => {
    const email = address(name);
    const result = await app.get(AuthService).register({ email, password: 'test-password-123', fullName: 'Auth Test', businessName: 'Code Test', acceptTerms: true });
    tenantIds.push(result.tenantId); return email;
  };

  beforeAll(async () => {
    if (!process.env.DATABASE_URL?.includes('/agopify_test')) throw new Error('Use the isolated agopify_test database');
    const module = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(AuthEmailService).useValue(mail).compile();
    app = module.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    app.setGlobalPrefix('api/v1'); app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init(); await app.getHttpAdapter().getInstance().ready();
    prisma = app.get(PrismaService);
    origin = app.get(ConfigService).get<string>('CORS_ORIGINS', 'http://localhost:4200').split(',')[0].trim();
  });
  afterAll(async () => {
    if (prisma) {
      await prisma.tenant.deleteMany({ where: { id: { in: tenantIds } } });
      await prisma.authAction.deleteMany({ where: { context: { path: ['email'], string_ends_with: `-${run}@example.test` } } });
      await prisma.user.deleteMany({ where: { email: { in: emails } } });
    }
    await app?.close();
  });

  it('registers without a password and creates the business only after email proof', async () => {
    const email = address('signup');
    const response = await app.inject({ method: 'POST', url: '/api/v1/auth/register-code/request', headers: headers(), payload: { email, fullName: 'Code Owner', businessName: 'Verified Business', acceptTerms: true } });
    expect(response.statusCode).toBe(200);
    expect(await prisma.user.findUnique({ where: { email } })).toBeNull();
    expect(response.json().accessToken).toBeUndefined();
    const delivery = deliveries.find((d) => d.to === email)!;
    const action = await prisma.authAction.findUniqueOrThrow({ where: { tokenHash: hashAuthToken(response.json().challengeId) } });
    expect(action.codeHash).not.toBe(hashAuthToken(delivery.code));
    expect(action.context).not.toHaveProperty('code');
    const result = await verify(response.json().challengeId, delivery.code, 'register-code');
    expect(result.statusCode).toBe(200);
    tenantIds.push(result.json().tenantId);
    expect(result.json().refreshToken).toBeUndefined();
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.emailVerifiedAt).not.toBeNull(); expect(user.passwordLoginEnabled).toBe(false);
    expect(await prisma.membership.findFirst({ where: { userId: user.id, tenantId: result.json().tenantId } })).toMatchObject({ role: 'OWNER' });
    expect((await verify(response.json().challengeId, delivery.code, 'register-code')).statusCode).toBe(401);
  });

  it('reports failed signup delivery and never creates an account or usable challenge', async () => {
    const email = address('delivery-failure');
    mail.sendCode.mockRejectedValueOnce(new Error('Delivery failed'));
    const response = await app.inject({ method: 'POST', url: '/api/v1/auth/register-code/request', headers: headers(), payload: { email, fullName: 'Code Owner', businessName: 'Business', acceptTerms: true } });
    expect(response.statusCode).toBe(503);
    expect(response.json().challengeId).toBeUndefined();
    expect(await prisma.user.findUnique({ where: { email } })).toBeNull();
    const action = await prisma.authAction.findFirstOrThrow({ where: { context: { path: ['email'], equals: email } } });
    expect(action.consumedAt).not.toBeNull();
  });

  it('requires accepted terms before sending a signup code', async () => {
    const response = await app.inject({ method: 'POST', url: '/api/v1/auth/register-code/request', payload: { email: address('terms'), fullName: 'Code Owner', businessName: 'Business', acceptTerms: false } });
    expect(response.statusCode).toBe(400);
  });

  it('does not disclose whether an account exists in the code-request response', async () => {
    const known = await create('known'); const unknown = address('unknown');
    const first = await request(known); const second = await request(unknown);
    expect(first.statusCode).toBe(200); expect(second.statusCode).toBe(200);
    expect(first.json().message).toBe(second.json().message);
    expect(first.json().resendAfter).toBe(60); expect(first.json().expiresIn).toBe(600);
    expect(deliveries.filter((d) => d.to === unknown)).toHaveLength(0);
  });

  it('commits failed attempts and locks the challenge after five guesses', async () => {
    const email = await create('attempts'); const response = await request(email);
    const delivery = deliveries.find((d) => d.to === email)!;
    const wrong = delivery.code === '000000' ? '000001' : '000000';
    for (let index = 0; index < 5; index++) expect((await verify(response.json().challengeId, wrong)).statusCode).toBe(401);
    const action = await prisma.authAction.findUniqueOrThrow({ where: { tokenHash: hashAuthToken(response.json().challengeId) } });
    expect(action.attempts).toBe(5); expect(action.consumedAt).not.toBeNull();
    expect((await verify(response.json().challengeId, delivery.code)).statusCode).toBe(401);
  });

  it('allows only one correct concurrent verification and rejects cross-purpose codes', async () => {
    const email = await create('concurrent'); const response = await request(email);
    const code = deliveries.find((d) => d.to === email)!.code;
    expect((await verify(response.json().challengeId, code, 'register-code')).statusCode).toBe(401);
    const results = await Promise.all([verify(response.json().challengeId, code), verify(response.json().challengeId, code)]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 401]);
  });

  it('enforces the resend cooldown and invalidates the preceding code after resend', async () => {
    const email = await create('resend'); const first = await request(email);
    const oldCode = deliveries.find((d) => d.to === email)!.code;
    expect((await request(email)).statusCode).toBe(429);
    await prisma.authAction.update({ where: { tokenHash: hashAuthToken(first.json().challengeId) }, data: { createdAt: new Date(Date.now() - 61_000) } });
    const second = await request(email); expect(second.statusCode).toBe(200);
    expect((await verify(first.json().challengeId, oldCode)).statusCode).toBe(401);
    expect((await verify(second.json().challengeId, deliveries.filter((d) => d.to === email).at(-1)!.code)).statusCode).toBe(200);
  });

  it('rejects expired codes and cross-origin cookie creation', async () => {
    const email = await create('expired'); const response = await request(email);
    const code = deliveries.find((d) => d.to === email)!.code;
    const attack = await app.inject({ method: 'POST', url: '/api/v1/auth/login-code/verify', headers: { ...headers(), origin: 'https://other.example.test' }, payload: { challengeId: response.json().challengeId, code } });
    expect(attack.statusCode).toBe(403);
    await prisma.authAction.update({ where: { tokenHash: hashAuthToken(response.json().challengeId) }, data: { expiresAt: new Date(0) } });
    expect((await verify(response.json().challengeId, code)).statusCode).toBe(401);
  });
});
