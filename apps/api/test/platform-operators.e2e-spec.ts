import { ConfigService } from '@nestjs/config';
import { ValidationPipe } from '@nestjs/common';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { AppModule } from '../src/app.module';
import { addPlanMonths } from '../src/billing/plan-period';
import { applyOperatorChange } from '../src/platform/platform-operators';
import { PrismaService } from '../src/prisma/prisma.service';

type Session = {
  accessToken: string;
  refreshToken: string;
  user: { platformRole?: string; permissions?: string[] };
};

/** Platform and business sessions never cross, and platform access follows the database role at once. */
describe('Platform operators (e2e)', () => {
  let app: NestFastifyApplication;
  let prisma: PrismaService;
  const run = randomBytes(3).toString('hex');
  const password = `Operador${run}2026`;
  const superEmail = `super-${run}@example.test`;
  const adminEmail = `admin-${run}@example.test`;
  const ownerEmail = `owner-${run}@example.test`;
  let tenantId: string;

  const post = (url: string, payload: object) =>
    app.inject({ method: 'POST', url, payload });
  const get = (url: string, token: string) =>
    app.inject({
      method: 'GET',
      url,
      headers: { authorization: `Bearer ${token}` },
    });
  const session = async (url: string, payload: object) =>
    (await post(url, payload)).json<Session>();
  const platformLogin = (email: string) =>
    session('/platform/auth/login', { email, password });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    prisma = app.get(PrismaService);

    const tenant = await prisma.tenant.create({
      data: { name: 'Ops test', slug: `ops-${run}` },
    });
    tenantId = tenant.id;
    const owner = await prisma.user.create({
      data: {
        email: ownerEmail,
        passwordHash: await bcrypt.hash(password, 4),
        fullName: 'Dueña',
      },
    });
    await prisma.membership.create({
      data: { userId: owner.id, tenantId, role: 'OWNER' },
    });
  });

  afterAll(async () => {
    if (prisma) {
      const users = await prisma.user.findMany({
        where: { email: { in: [superEmail, adminEmail, ownerEmail] } },
        select: { id: true },
      });
      const ids = users.map((user) => user.id);
      await prisma.platformAuditLog.deleteMany({
        where: { targetUserId: { in: ids } },
      });
      await prisma.platformAuditLog.deleteMany({
        where: { actorUserId: { in: ids } },
      });
      await prisma.tenant.deleteMany({ where: { id: tenantId } });
      await prisma.user.deleteMany({ where: { id: { in: ids } } });
    }
    await app?.close();
  });

  it('creates operators only through the CLI service and audits it', async () => {
    const created = await applyOperatorChange(prisma, {
      kind: 'grant',
      email: superEmail,
      role: 'SUPERADMIN',
      fullName: 'Super',
      password,
    });
    expect(created.actions).toEqual(['operator.created']);
    await applyOperatorChange(prisma, {
      kind: 'grant',
      email: adminEmail,
      role: 'ADMIN',
      password,
    });
    await expect(
      applyOperatorChange(prisma, {
        kind: 'grant',
        email: `weak-${run}@example.test`,
        role: 'ADMIN',
        password: 'corta1',
      }),
    ).rejects.toThrow();
    expect(
      await prisma.platformAuditLog.count({
        where: { targetUserId: created.userId, action: 'operator.created' },
      }),
    ).toBe(1);
  });

  it('keeps platform and business sessions apart', async () => {
    const operator = await platformLogin(superEmail);
    expect(operator.user.platformRole).toBe('SUPERADMIN');
    expect((await get('/platform/me', operator.accessToken)).statusCode).toBe(
      200,
    );
    expect((await get('/tenants/me', operator.accessToken)).statusCode).toBe(
      401,
    );
    expect(
      (await post('/auth/refresh', { refreshToken: operator.refreshToken }))
        .statusCode,
    ).toBe(401);

    const business = await session('/auth/login', {
      email: ownerEmail,
      password,
    });
    expect((await get('/tenants/me', business.accessToken)).statusCode).toBe(
      200,
    );
    expect((await get('/platform/me', business.accessToken)).statusCode).toBe(
      401,
    );
    expect(
      (
        await post('/platform/auth/refresh', {
          refreshToken: business.refreshToken,
        })
      ).statusCode,
    ).toBe(401);
    expect(
      (await post('/platform/auth/login', { email: ownerEmail, password }))
        .statusCode,
    ).toBe(401);

    const refreshed = await session('/platform/auth/refresh', {
      refreshToken: operator.refreshToken,
    });
    expect((await get('/platform/me', refreshed.accessToken)).statusCode).toBe(
      200,
    );
  });

  it('groups overview activity by Lima date and lists upcoming expirations in order', async () => {
    const admin = await platformLogin(adminEmail);
    const path = '/platform/overview';
    const beforeResponse = await get(path, admin.accessToken);
    expect(beforeResponse.statusCode).toBe(200);
    type Day = { date: string; count: number };
    type Overview = { expiring: number; expirationsByDay: Day[]; registrationsByDay: Day[] };
    const before = beforeResponse.json<Overview>();
    const day = 86_400_000;
    const offset = 5 * 3_600_000;
    const localDate = (instant: number) => new Date(instant - offset).toISOString().slice(0, 10);
    const midnight = Date.parse(`${localDate(Date.now())}T00:00:00-05:00`);
    const firstExpiry = midnight + 2 * day - 1;
    const secondExpiry = firstExpiry + 1;
    const slug = `overview-${run}`;

    try {
      await prisma.tenant.createMany({
        data: [
          { name: 'First', slug: `${slug}-first`, createdAt: new Date(midnight - 1), planExpiresAt: new Date(firstExpiry) },
          { name: 'Second', slug: `${slug}-second`, createdAt: new Date(midnight), planExpiresAt: new Date(secondExpiry) },
          { name: 'Suspended', slug: `${slug}-suspended`, createdAt: new Date(midnight - 31 * day), planExpiresAt: new Date(firstExpiry), suspendedAt: new Date() },
          { name: 'Later', slug: `${slug}-later`, createdAt: new Date(midnight - 31 * day), planExpiresAt: new Date(midnight + 9 * day) },
        ],
      });
      const response = await get(path, admin.accessToken);
      expect(response.statusCode).toBe(200);
      const overview = response.json<Overview>();
      const countOn = (points: Day[], instant: number) =>
        points.find(({ date }) => date === localDate(instant))?.count ?? 0;

      expect(overview.registrationsByDay).toHaveLength(30);
      expect(overview.expirationsByDay).toHaveLength(8);
      expect(overview.expiring).toBe(before.expiring + 2);
      for (const instant of [firstExpiry, secondExpiry]) {
        expect(countOn(overview.expirationsByDay, instant)).toBe(countOn(before.expirationsByDay, instant) + 1);
      }
      for (const instant of [midnight - 1, midnight]) {
        expect(countOn(overview.registrationsByDay, instant)).toBe(countOn(before.registrationsByDay, instant) + 1);
      }
      const list = await get(`/platform/tenants?state=expiring&q=${slug}`, admin.accessToken);
      expect(list.statusCode).toBe(200);
      expect(list.json<{ items: { slug: string }[] }>().items.map(item => item.slug)).toEqual([
        `${slug}-first`, `${slug}-second`,
      ]);
    } finally {
      await prisma.tenant.deleteMany({ where: { slug: { startsWith: slug } } });
    }
  });

  it('restricts financial and operator actions to Superadmin and keeps business credentials out', async () => {
    const admin = await platformLogin(adminEmail);
    const business = await session('/auth/login', { email: ownerEmail, password });
    for (const url of ['/platform/operators', '/platform/tenants']) {
      expect((await get(url, business.accessToken)).statusCode).toBe(401);
    }
    expect((await get('/platform/operators', admin.accessToken)).statusCode).toBe(403);
    expect((await get('/platform/tenants', admin.accessToken)).statusCode).toBe(200);
    const denied = await app.inject({ method: 'POST', url: `/platform/tenants/${tenantId}/activation`, headers: { authorization: `Bearer ${admin.accessToken}` }, payload: {} });
    expect(denied.statusCode).toBe(403);
    expect((await get('/platform/tenants?page=0', admin.accessToken)).statusCode).toBe(400);
    expect((await get('/platform/tenants?state=invalid', admin.accessToken)).statusCode).toBe(400);
  });

  it('extends a trial once without creating a payment', async () => {
    const operator = await platformLogin(superEmail);
    const admin = await platformLogin(adminEmail);
    const tenant = await prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    const dto = { reason: 'Solicitud de prueba', expectedUpdatedAt: tenant.updatedAt.toISOString() };
    const send = (accessToken: string) => app.inject({
      method: 'POST',
      url: `/platform/tenants/${tenantId}/trial`,
      headers: { authorization: `Bearer ${accessToken}` },
      payload: dto,
    });

    expect((await send(admin.accessToken)).statusCode).toBe(403);
    const results = await Promise.all([send(operator.accessToken), send(operator.accessToken)]);
    expect(results.map(({ statusCode }) => statusCode).sort()).toEqual([201, 409]);
    const updated = await prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    expect(updated.planTier).toBe('START');
    expect(updated.planTrial).toBe(true);
    expect(updated.planExpiresAt!.getTime() - tenant.planExpiresAt!.getTime()).toBe(7 * 86400000);
    expect(await prisma.payment.count({ where: { tenantId } })).toBe(0);
    expect(await prisma.platformAuditLog.count({
      where: { targetTenantId: tenantId, action: 'billing.trial_granted' },
    })).toBe(1);
  });

  it('records a transfer once under concurrent retries, rejects reused references and stale reviews', async () => {
    const operator = await platformLogin(superEmail);
    const tenant = await prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    const dto = { kind: 'transfer', planTier: 'START', months: 1, amountCents: 4900, currency: 'PEN', reference: `BANK-${run}`, reason: 'Pago confirmado en banco', paidAt: new Date(Date.now() - 60000).toISOString(), expectedUpdatedAt: tenant.updatedAt.toISOString() };
    const detail = await get(`/platform/tenants/${tenantId}`, operator.accessToken);
    const { plans } = detail.json<{ plans: { id: string; periods: { months: number; expiresAt: string }[] }[] }>();
    const preview = plans.find(({ id }) => id === 'START')?.periods.find(({ months }) => months === 1);
    const expected = addPlanMonths(tenant.planExpiresAt!, 1);
    expect(preview?.expiresAt).toBe(expected.toISOString());
    const send = (payload: object) => app.inject({ method: 'POST', url: `/platform/tenants/${tenantId}/activation`, headers: { authorization: `Bearer ${operator.accessToken}` }, payload });
    const results = await Promise.all([send(dto), send(dto)]);
    expect(results.map(response => response.statusCode)).toEqual([201, 201]);
    expect(results.map(response => response.json<{ duplicate: boolean }>().duplicate).sort()).toEqual([false, true]);
    const updated = await prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    expect(updated.planTrial).toBe(false);
    expect(updated.planExpiresAt).toEqual(expected);
    expect(await prisma.payment.count({ where: { tenantId, provider: 'bank_transfer' } })).toBe(1);
    expect(await prisma.platformAuditLog.count({ where: { targetTenantId: tenantId, action: 'billing.transfer_recorded' } })).toBe(1);
    expect((await send({ ...dto, amountCents: 5900 })).statusCode).toBe(409);
    expect((await send({ ...dto, reference: `OTHER-${run}` })).statusCode).toBe(409);
    expect((await send({ ...dto, amountCents: -1 })).statusCode).toBe(400);
    expect((await send({ ...dto, kind: 'courtesy' })).statusCode).toBe(400);
    const trial = await app.inject({
      method: 'POST',
      url: `/platform/tenants/${tenantId}/trial`,
      headers: { authorization: `Bearer ${operator.accessToken}` },
      payload: { reason: 'Solicitud de prueba', expectedUpdatedAt: updated.updatedAt.toISOString() },
    });
    expect(trial.statusCode).toBe(409);
    const business = await session('/auth/login', { email: ownerEmail, password });
    const history = await get('/billing/history', business.accessToken);
    expect(history.statusCode).toBe(200);
    expect(history.body).toContain('Plan Inicia');
    expect(history.body).not.toContain('Pago confirmado en banco');
    expect(history.body).not.toContain('rawPayload');
  });

  it('suspends access without changing paid dates and restores access on reactivation', async () => {
    const admin = await platformLogin(adminEmail);
    const business = await session('/auth/login', { email: ownerEmail, password });
    const before = await prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    for (const suspended of [true, false]) {
      const response = await app.inject({ method: 'POST', url: `/platform/tenants/${tenantId}/suspension`, headers: { authorization: `Bearer ${admin.accessToken}` }, payload: { suspended, reason: 'Revisión administrativa' } });
      expect(response.statusCode).toBe(201);
      expect((await get('/tenants/me', business.accessToken)).statusCode).toBe(suspended ? 403 : 200);
    }
    const after = await prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    expect(after.planExpiresAt).toEqual(before.planExpiresAt);
  });

  it('uses separate HttpOnly cookies, validates origin and revokes access on logout', async () => {
    const origin = app.get(ConfigService).get<string>('CORS_ORIGINS', 'http://localhost:4200').split(',')[0].trim();
    const response = await app.inject({ method: 'POST', url: '/platform/auth/login', headers: { origin, 'x-requested-with': 'AgopifyConsole' }, payload: { email: superEmail, password } });
    expect(response.statusCode).toBe(201);
    expect(response.json()).not.toHaveProperty('refreshToken');
    const cookieHeader = response.headers['set-cookie'];
    const cookie = (Array.isArray(cookieHeader) ? cookieHeader[0] : String(cookieHeader));
    expect(cookie).toContain('agopify_platform_refresh=');
    expect(cookie).toContain('HttpOnly');
    const cookieValue = cookie.split(';')[0];
    const token = response.json<{ accessToken: string }>().accessToken;
    expect((await app.inject({ method: 'POST', url: '/platform/auth/refresh', headers: { origin: 'https://attacker.test', cookie: cookieValue }, payload: {} })).statusCode).toBe(403);
    expect((await app.inject({ method: 'POST', url: '/platform/auth/logout', headers: { origin, cookie: cookieValue }, payload: {} })).statusCode).toBe(201);
    expect((await get('/platform/me', token)).statusCode).toBe(401);
  });

  it('audits console operator updates with the authenticated actor and omits profile PII', async () => {
    const operator = await platformLogin(superEmail);
    const response = await app.inject({ method: 'POST', url: '/platform/operators', headers: { authorization: `Bearer ${operator.accessToken}` }, payload: { email: adminEmail, role: 'ADMIN', fullName: 'Operador de prueba', reason: 'Actualización de identidad' } });
    expect(response.statusCode).toBe(201);
    const admin = await prisma.user.findUniqueOrThrow({ where: { email: adminEmail } });
    const actor = await prisma.user.findUniqueOrThrow({ where: { email: superEmail } });
    const entry = await prisma.platformAuditLog.findFirstOrThrow({ where: { targetUserId: admin.id, action: 'operator.profile_updated' } });
    expect(entry.actorUserId).toBe(actor.id);
    expect(JSON.stringify(entry.metadata)).not.toContain('Operador de prueba');
  });

  it('cuts platform access as soon as the role is revoked', async () => {
    const admin = await platformLogin(adminEmail);
    expect(admin.user.permissions).toContain('support.assist');
    expect(admin.user.permissions).not.toContain('operators.manage');
    expect((await get('/platform/me', admin.accessToken)).statusCode).toBe(200);

    await applyOperatorChange(prisma, { kind: 'revoke', email: adminEmail });
    expect((await get('/platform/me', admin.accessToken)).statusCode).toBe(401);
    expect(
      (
        await post('/platform/auth/refresh', {
          refreshToken: admin.refreshToken,
        })
      ).statusCode,
    ).toBe(401);
    expect(
      (await post('/platform/auth/login', { email: adminEmail, password }))
        .statusCode,
    ).toBe(401);
  });

  it('never leaves the platform without a SUPERADMIN', async () => {
    const others = await prisma.user.count({
      where: { platformRole: 'SUPERADMIN', email: { not: superEmail } },
    });
    if (others > 0) return;
    await expect(
      applyOperatorChange(prisma, { kind: 'revoke', email: superEmail }),
    ).rejects.toThrow(/último SUPERADMIN/);
    await expect(
      applyOperatorChange(prisma, {
        kind: 'grant',
        email: superEmail,
        role: 'ADMIN',
      }),
    ).rejects.toThrow(/último SUPERADMIN/);
  });
});
