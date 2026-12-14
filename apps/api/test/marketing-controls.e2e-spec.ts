import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { PlanLimitsService } from '../src/billing/plan-limits.service';
import { MarketingControlsController } from '../src/marketing/marketing-controls.controller';
import { MarketingControlsService } from '../src/marketing/marketing-controls.service';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Marketing controls (HTTP and isolated PostgreSQL)', () => {
  const prisma = new PrismaService();
  const config = new ConfigService({
    MARKETING_WHATSAPP_ENABLED: 'false',
  });
  let app: NestFastifyApplication;
  let tenantId: string;

  beforeAll(async () => {
    const [database] = await prisma.$queryRaw<
      { name: string }[]
    >`SELECT current_database() AS name`;
    expect(database.name).toBe('agopify_test');
    const module = await Test.createTestingModule({
      controllers: [MarketingControlsController],
      providers: [
        MarketingControlsService,
        PlanLimitsService,
        { provide: PrismaService, useValue: prisma },
        { provide: ConfigService, useValue: config },
      ],
    }).compile();
    const adapter = new FastifyAdapter();
    adapter.getInstance().addHook('preHandler', (request, _reply, done) => {
      Object.assign(request, {
        user: {
          tenantId,
          userId: 'test-actor',
          membershipRole: request.headers['x-fixture-role'] ?? 'OWNER',
        },
      });
      done();
    });
    app = module.createNestApplication<NestFastifyApplication>(adapter);
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    await app.init();
    await adapter.getInstance().ready();
  });

  afterAll(async () => {
    await app?.close();
    await prisma.$disconnect();
  });

  it('defaults paused, audits changes once and never allows dispatch', async () => {
    const slugs = [`controls-${randomUUID()}`, `controls-${randomUUID()}`];
    try {
      const [a, b] = await Promise.all(
        slugs.map((slug) =>
          prisma.tenant.create({
            data: { name: slug, slug, planTier: 'GROW', planTrial: false },
          }),
        ),
      );
      tenantId = a.id;
      const [sender, foreign, instagram] = await Promise.all([
        prisma.channel.create({
          data: {
            tenantId,
            type: 'WHATSAPP',
            healthStatus: 'CONNECTED',
            externalId: randomUUID(),
          },
        }),
        prisma.channel.create({ data: { tenantId: b.id, type: 'WHATSAPP' } }),
        prisma.channel.create({ data: { tenantId, type: 'INSTAGRAM' } }),
      ]);
      const tenantUrl = '/marketing/controls/tenant';
      const senderUrl = `/marketing/controls/whatsapp/${sender.id}`;
      const update = (url: string, paused: unknown, role = 'OWNER') =>
        app.inject({
          method: 'PUT',
          url,
          payload: { paused },
          headers: { 'x-fixture-role': role },
        });
      const inspect = async () =>
        (await app.inject({ method: 'GET', url: senderUrl })).json<unknown>();
      expect(await inspect()).toMatchObject({
        capabilities: { channel: 'WHATSAPP', liveDispatch: false },
        dispatch: {
          decision: 'DENY',
          blockers: [
            'DISPATCH_DISABLED',
            'WHATSAPP_DISABLED',
            'TENANT_PAUSED',
            'SENDER_PAUSED',
          ],
        },
      });
      config.set('MARKETING_WHATSAPP_ENABLED', 'true');
      expect((await update(tenantUrl, 'false')).statusCode).toBe(400);
      expect((await update(tenantUrl, false, 'AGENT')).statusCode).toBe(403);
      expect(
        (await update(`/marketing/controls/whatsapp/${foreign.id}`, false))
          .statusCode,
      ).toBe(404);
      expect(
        (await update(`/marketing/controls/whatsapp/${instagram.id}`, false))
          .statusCode,
      ).toBe(404);
      expect((await update(tenantUrl, false)).statusCode).toBe(204);
      const requests = await Promise.all([
        update(senderUrl, false),
        update(senderUrl, false),
      ]);
      expect(requests.map((response) => response.statusCode)).toEqual([
        204, 204,
      ]);
      expect(await inspect()).toMatchObject({
        tenantPaused: false,
        senderPaused: false,
        dispatch: { decision: 'DENY', blockers: ['DISPATCH_DISABLED'] },
      });
      expect((await update(tenantUrl, true)).statusCode).toBe(204);
      expect(await inspect()).toMatchObject({
        dispatch: { blockers: ['DISPATCH_DISABLED', 'TENANT_PAUSED'] },
      });
      const history = await prisma.marketingControlChange.findMany({
        where: { tenantId },
      });
      expect(history).toHaveLength(3);
      expect(history).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            actorId: 'test-actor',
            channelId: sender.id,
            paused: false,
          }),
          expect.objectContaining({
            actorId: 'test-actor',
            channelId: null,
            paused: true,
          }),
        ]),
      );
      await prisma.tenant.update({
        where: { id: tenantId },
        data: { planTier: 'START' },
      });
      expect(
        (await app.inject({ method: 'GET', url: senderUrl })).statusCode,
      ).toBe(403);
      expect((await update(tenantUrl, false)).statusCode).toBe(403);
    } finally {
      await prisma.tenant.deleteMany({ where: { slug: { in: slugs } } });
    }
  });
});
