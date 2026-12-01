import { ServiceUnavailableException, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { randomBytes } from 'node:crypto';
import * as bcrypt from 'bcryptjs';
import { AppModule } from '../src/app.module';
import { AuthService } from '../src/auth/auth.service';
import { AuthEmailService } from '../src/auth/auth-email.service';
import { hashAuthToken } from '../src/auth/auth-actions.service';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Account security and platform recovery (isolated database)', () => {
  let app: NestFastifyApplication;
  let prisma: PrismaService;
  let origin: string;
  const run = randomBytes(5).toString('hex');
  const userIds: string[] = [];
  const tenantIds: string[] = [];
  const codes: Array<{ purpose: string; code: string }> = [];
  const links: Array<{ to: string; token: string }> = [];
  const mail = { available: true, sendCode: jest.fn(async (_to: string, purpose: string, code: string) => { codes.push({ purpose, code }); }), send: jest.fn(async (to: string, _purpose: string, token: string) => { links.push({ to, token }); }), passwordChanged: jest.fn().mockResolvedValue(true) };
  type Session = { accessToken: string; user: { id: string }; tenantId: string };
  const headers = (session: Session) => ({ authorization: `Bearer ${session.accessToken}`, origin, 'x-requested-with': 'AgopifyConsole' });
  const post = (session: Session, url: string, payload: object = {}) => app.inject({ method: 'POST', url: `/api/v1/${url}`, headers: headers(session), payload });
  const get = (session: Session, url: string) => app.inject({ method: 'GET', url: `/api/v1/${url}`, headers: headers(session) });
  const create = async (name: string) => {
    const result = await app.get(AuthService).register({ email: `${name}-${run}@example.test`, password: 'generated-placeholder', fullName: 'Security Test', businessName: 'Security Test', acceptTerms: true }, { emailCode: true });
    userIds.push(result.user.id); tenantIds.push(result.tenantId);
    return result;
  };
  const secondSession = async (first: Session) => {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: first.user.id } });
    return app.get(AuthService).issueTokens({ userId: user.id, email: user.email, tenantId: first.tenantId, membershipRole: 'OWNER' });
  };
  beforeAll(async () => {
    if (!process.env.DATABASE_URL?.includes('/agopify_test')) throw new Error('Use the isolated agopify_test database');
    const module = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(AuthEmailService).useValue(mail).compile();
    app = module.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init(); await app.getHttpAdapter().getInstance().ready();
    prisma = app.get(PrismaService);
    origin = app.get(ConfigService).get<string>('CORS_ORIGINS', 'http://localhost:4200').split(',')[0].trim();
  });
  afterAll(async () => {
    if (prisma) {
      await prisma.platformAuditLog.deleteMany({ where: { OR: [{ actorUserId: { in: userIds } }, { targetTenantId: { in: tenantIds } }] } });
      await prisma.tenant.deleteMany({ where: { id: { in: tenantIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    await app?.close();
  });

  it('requires a session-bound code, consumes it once and immediately revokes other sessions', async () => {
    const first = await create('setup'); const other = await secondSession(first); const foreign = await create('foreign');
    const pendingLogin = await app.inject({ method: 'POST', url: '/api/v1/auth/login-code/request', payload: { email: first.user.email } });
    const pendingCode = codes.at(-1)!.code;
    expect((await post(first, 'account/password', { newPassword: 'una frase larga para mi cuenta' })).statusCode).toBe(400);
    expect((await post(first, 'account/password/code')).statusCode).toBe(201);
    // Cooldown is enforced independently of the client countdown.
    expect((await post(first, 'account/password/code')).statusCode).toBe(429);
    const action = await prisma.authAction.findFirstOrThrow({ where: { userId: first.user.id, purpose: 'account-password' } });
    // Obtain the challenge from a fresh request on another fixture, never from stored hashes.
    await prisma.authAction.update({ where: { id: action.id }, data: { createdAt: new Date(Date.now() - 61_000) } });
    const request = await post(first, 'account/password/code');
    const payload = { challengeId: request.json().challengeId, code: codes.at(-1)!.code, newPassword: 'una frase larga para mi cuenta 🌳' };
    expect((await post(other, 'account/password', payload)).statusCode).toBe(400);
    expect((await post(foreign, 'account/password', payload)).statusCode).toBe(400);
    const results = await Promise.all([post(first, 'account/password', payload), post(first, 'account/password', payload)]);
    expect(results.map(result => result.statusCode).sort()).toEqual([201, 400]);
    expect((await get(other, 'account/me')).statusCode).toBe(401);
    expect((await get(first, 'account/me')).json().passwordLoginEnabled).toBe(true);
    expect((await app.inject({ method: 'POST', url: '/api/v1/auth/login-code/verify', headers: { origin, 'x-requested-with': 'AgopifyConsole' }, payload: { challengeId: pendingLogin.json().challengeId, code: pendingCode } })).statusCode).toBe(401);
    const account = await prisma.user.findUniqueOrThrow({ where: { id: first.user.id } });
    const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email: account.email, password: payload.newPassword } });
    expect(login.statusCode).toBe(201);
    expect(mail.passwordChanged).toHaveBeenCalledWith(account.email);
    expect((await post(first, 'account/password/code')).statusCode).toBe(400);
    expect((await post(first, 'account/password', { currentPassword: 'wrong-password', newPassword: 'otra frase larga y diferente' })).statusCode).toBe(400);
    expect((await post(first, 'account/password', { currentPassword: payload.newPassword, newPassword: 'otra frase larga y diferente' })).statusCode).toBe(201);
  });

  it('commits five failed attempts, rejects expired challenges and invalidates failed deliveries', async () => {
    const session = await create('attempts');
    const response = await post(session, 'account/password/code');
    const code = codes.at(-1)!.code;
    const payload = { challengeId: response.json().challengeId, code: code === '000000' ? '111111' : '000000', newPassword: 'una frase suficientemente larga' };
    for (let i = 0; i < 5; i++) expect((await post(session, 'account/password', payload)).statusCode).toBe(400);
    const action = await prisma.authAction.findUniqueOrThrow({ where: { tokenHash: hashAuthToken(payload.challengeId) } });
    expect(action.attempts).toBe(5); expect(action.consumedAt).not.toBeNull();
    expect((await post(session, 'account/password', { ...payload, code })).statusCode).toBe(400);
    const expiredSession = await create('expired'); const expired = await post(expiredSession, 'account/password/code');
    await prisma.authAction.update({ where: { tokenHash: hashAuthToken(expired.json().challengeId) }, data: { expiresAt: new Date(0) } });
    expect((await post(expiredSession, 'account/password', { ...payload, challengeId: expired.json().challengeId, code: codes.at(-1)!.code })).statusCode).toBe(400);
    const failedSession = await create('delivery'); mail.sendCode.mockRejectedValueOnce(new ServiceUnavailableException('Unavailable'));
    expect((await post(failedSession, 'account/password/code')).statusCode).toBe(503);
    expect((await prisma.authAction.findFirstOrThrow({ where: { userId: failedSession.user.id, purpose: 'account-password' } })).consumedAt).not.toBeNull();
  });

  it('authorizes recovery by tenant membership and permission, audits delivery and keeps roles unchanged', async () => {
    const customer = await create('customer'); const foreign = await create('outside');
    const operatorPassword = 'operator-password-test';
    const operator = async (role: 'ADMIN' | 'SUPERADMIN') => {
      const user = await prisma.user.create({ data: { email: `${role.toLowerCase()}-${run}@example.test`, passwordHash: await bcrypt.hash(operatorPassword, 4), platformRole: role } }); userIds.push(user.id);
      return (await app.inject({ method: 'POST', url: '/api/v1/platform/auth/login', payload: { email: user.email, password: operatorPassword } })).json<Session>();
    };
    const admin = await operator('ADMIN'); const superadmin = await operator('SUPERADMIN');
    const path = `platform/tenants/${customer.tenantId}/members/${customer.user.id}/recovery`;
    expect((await post(admin, path, { reason: 'Solicitud del cliente' })).statusCode).toBe(403);
    expect((await post(customer, path, { reason: 'Solicitud del cliente' })).statusCode).toBe(401);
    expect((await post(superadmin, `platform/tenants/${foreign.tenantId}/members/${customer.user.id}/recovery`, { reason: 'Solicitud del cliente' })).statusCode).toBe(404);
    const members = await get(superadmin, `platform/tenants/${customer.tenantId}/members`);
    expect(members.json()[0].user.id).toBe(customer.user.id);
    expect((await post(superadmin, path, { reason: 'Solicitud del cliente' })).statusCode).toBe(201);
    const unchanged = await prisma.user.findUniqueOrThrow({ where: { id: customer.user.id } });
    expect(unchanged.platformRole).toBeNull(); expect(unchanged.passwordLoginEnabled).toBe(false);
    expect((await post(superadmin, path, { reason: 'Solicitud del cliente' })).statusCode).toBe(429);
    const records = await prisma.platformAuditLog.findMany({ where: { targetUserId: customer.user.id } });
    expect(records.some(record => record.action === 'account.recovery.sent')).toBe(true);
    expect(JSON.stringify(records)).not.toContain(unchanged.email);
    const reset = await app.inject({ method: 'POST', url: '/api/v1/auth/reset-password', payload: { token: links.at(-1)!.token, password: 'mi nueva frase de recuperación' } });
    expect(reset.statusCode).toBe(200);
    expect((await get(customer, 'account/me')).statusCode).toBe(401);
  });
});
