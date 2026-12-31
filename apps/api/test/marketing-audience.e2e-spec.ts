import { ValidationPipe } from '@nestjs/common';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { MarketingAudienceController } from '../src/marketing/marketing-audience.controller';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { CustomersService } from '../src/customers/customers.service';
import { PlanLimitsService } from '../src/billing/plan-limits.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { MarketingAudienceService } from '../src/marketing/marketing-audience.service';
import { MarketingConsentRetentionService } from '../src/marketing/marketing-consent-retention.service';
import { recordWhatsAppConsent } from '../src/marketing/whatsapp-consent';

describe('Marketing audiences (isolated PostgreSQL)', () => {
  const prisma = new PrismaService();
  const service = new MarketingAudienceService(
    prisma,
    new CustomersService(prisma),
    new PlanLimitsService(prisma),
    new MarketingConsentRetentionService(new ConfigService(), prisma),
  );

  let app: NestFastifyApplication;
  beforeAll(async () => {
    const [database] = await prisma.$queryRaw<
      { name: string }[]
    >`SELECT current_database() AS name`;
    expect(database.name).toBe('agopify_test');
    const module = await Test.createTestingModule({
      controllers: [MarketingAudienceController],
      providers: [{ provide: MarketingAudienceService, useValue: service }],
    }).compile();
    const adapter = new FastifyAdapter();
    adapter.getInstance().addHook('preHandler', (request, _reply, done) => {
      Object.assign(request, {
        user: {
          tenantId: request.headers['x-fixture-tenant'],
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
      }),
    );
    await app.init();
    await adapter.getInstance().ready();
  });
  afterAll(async () => {
    await app?.close();
    await prisma.$disconnect();
  });

  it('emits only changes between snapshots and deduplicates customer tags by tenant', async () => {
    const tenants = await Promise.all(
      [1, 2].map(() =>
        prisma.tenant.create({
          data: {
            slug: randomUUID(),
            name: 'Comercio sintético',
            planTier: 'GROW',
            planTrial: false,
          },
        }),
      ),
    );
    const [owner, other] = tenants;
    try {
      const customers = await Promise.all(
        ['A', 'B'].map((name) =>
          prisma.manualCustomer.create({ data: { tenantId: owner.id, name } }),
        ),
      );
      const [first, second] = customers.map(
        (customer) => `manual-${customer.id}`,
      );
      const tag = (tenantId: string, role = 'OWNER') =>
        app.inject({
          method: 'POST',
          url: `/marketing/audiences/customers/${first}/tags`,
          headers: { 'x-fixture-tenant': tenantId, 'x-fixture-role': role },
          payload: { tag: 'vip' },
        });
      expect((await tag(other.id)).statusCode).toBe(404);
      expect((await tag(owner.id, 'AGENT')).statusCode).toBe(403);
      const audience = await service.save(owner.id, 'Segmento', {
        members: [first],
      });
      await service.snapshot(owner.id, audience.id, audience.revision);
      await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SET LOCAL agopify.marketing_segment_events = 'on'`;
        await tx.$executeRaw`SET LOCAL agopify.marketing_customer_events = 'on'`;
        for (const customerKeys of [[second], [second]]) {
          await tx.marketingAudienceSnapshot.create({
            data: {
              tenantId: owner.id,
              audienceId: audience.id,
              revision: audience.revision,
              rules: { members: customerKeys },
              customerKeys,
              eligibleRecipientKeys: [],
            },
          });
        }
        await tx.marketingCustomerTag.create({
          data: { tenantId: owner.id, customerKey: first, tag: 'vip' },
        });
      });
      expect((await tag(owner.id)).json<unknown>()).toMatchObject({
        added: false,
      });
      const events = await prisma.marketingAutomationEvent.findMany({
        where: { tenantId: owner.id, domainEvent: true },
        select: { type: true, subjectKey: true, facts: true },
      });
      expect(events).toHaveLength(3);
      expect(events).toContainEqual({
        type: 'TAG_ADDED',
        subjectKey: first,
        facts: { tag: 'vip' },
      });
      expect(events).toContainEqual({
        type: 'SEGMENT_CHANGED',
        subjectKey: `segment:${audience.id}:${first}`,
        facts: { inSegment: false },
      });
      expect(events).toContainEqual({
        type: 'SEGMENT_CHANGED',
        subjectKey: `segment:${audience.id}:${second}`,
        facts: { inSegment: true },
      });
    } finally {
      await prisma.tenant.deleteMany({
        where: { id: { in: tenants.map((tenant) => tenant.id) } },
      });
    }
  });

  it('evaluates nested rules, preserves a snapshot and respects consent and tenant isolation', async () => {
    const slugs = [randomUUID(), randomUUID()];
    const [owner, other] = await Promise.all(
      slugs.map((slug) =>
        prisma.tenant.create({
          data: { slug, name: slug, planTier: 'GROW', planTrial: false },
        }),
      ),
    );
    try {
      const channel = await prisma.channel.create({
        data: {
          tenantId: owner.id,
          type: 'WHATSAPP',
          healthStatus: 'CONNECTED',
          externalId: '988932',
        },
      });
      const threadId = '51900000001';
      const conversation = await prisma.conversation.create({
        data: {
          tenantId: owner.id,
          channelId: channel.id,
          externalThreadId: threadId,
          contactName: 'Ana',
        },
      });
      await prisma.manualCustomer.createMany({
        data: [
          { tenantId: owner.id, name: 'Ana manual' },
          { tenantId: other.id, name: 'Ana ajena' },
        ],
      });
      const rules = {
        all: [
          { field: 'name', value: 'Ana' },
          {
            any: [
              { field: 'channel', value: 'WHATSAPP' },
              { field: 'channel', value: 'MANUAL' },
            ],
          },
          { not: { field: 'pendingPayment', value: true } },
        ],
      };
      const record = (text: string, receivedAt: number) =>
        recordWhatsAppConsent(prisma, {
          tenantId: owner.id,
          threadId,
          conversationId: conversation.id,
          receivedAt,
          messageId: randomUUID(),
          text,
        });
      await record(
        'Acepto recibir promociones por WhatsApp',
        Date.now() - 1000,
      );
      expect(await service.preview(owner.id, rules)).toMatchObject({
        contacts: 2,
        eligibleRecipients: 1,
      });
      await expect(
        service.preview(owner.id, { sql: 'SELECT *' }),
      ).rejects.toMatchObject({ status: 400 });
      const headers = { 'x-fixture-tenant': owner.id };
      const url = '/marketing/audiences';
      expect(
        (
          await app.inject({
            method: 'POST',
            url,
            headers: { ...headers, 'x-fixture-role': 'AGENT' },
            payload: { name: 'Prueba', rules },
          })
        ).statusCode,
      ).toBe(403);
      const created = await app.inject({
        method: 'POST',
        url,
        headers,
        payload: { name: 'Audiencia de prueba', rules },
      });
      expect(created.statusCode).toBe(201);
      const audience = created.json<{ id: string; revision: number }>();
      const previewHttp = await app.inject({
        method: 'POST',
        url: url + '/preview',
        headers,
        payload: { rules },
      });
      expect(previewHttp.statusCode).toBe(200);
      expect(previewHttp.json<unknown>()).toMatchObject({
        contacts: 2,
        eligibleRecipients: 1,
      });
      const snapshot = await service.snapshot(
        owner.id,
        audience.id,
        audience.revision,
      );
      expect(snapshot.customerKeys).toHaveLength(2);
      expect(snapshot.eligibleRecipientKeys).toHaveLength(1);
      await record('STOP', Date.now());
      expect(await service.preview(owner.id, rules)).toMatchObject({
        contacts: 2,
        eligibleRecipients: 0,
      });
      expect(
        (
          await prisma.marketingAudienceSnapshot.findUniqueOrThrow({
            where: { id: snapshot.id },
          })
        ).eligibleRecipientKeys,
      ).toHaveLength(1);
      expect(await service.list(other.id)).toEqual([]);
      await expect(
        service.snapshot(other.id, audience.id, audience.revision),
      ).rejects.toMatchObject({ status: 404 });
      await service.save(
        owner.id,
        'Cambió',
        { field: 'channel', value: 'WHATSAPP' },
        { id: audience.id, revision: audience.revision },
      );
      await expect(
        service.snapshot(owner.id, audience.id, audience.revision),
      ).rejects.toMatchObject({ status: 409 });
      const extras = await prisma.conversation.createManyAndReturn({
        data: Array.from({ length: 250 }, (_, index) => ({
          tenantId: owner.id,
          channelId: channel.id,
          externalThreadId: String(51910000000 + index),
          contactName: 'Cliente de lote',
        })),
      });
      const last = extras.at(-1)!;
      await recordWhatsAppConsent(prisma, {
        tenantId: owner.id,
        threadId: last.externalThreadId!,
        conversationId: last.id,
        text: 'Acepto recibir promociones por WhatsApp',
        messageId: randomUUID(),
        receivedAt: Date.now(),
      });
      const members = [
        `conversation-${conversation.id}`,
        ...extras.map((extra) => `conversation-${extra.id}`),
      ];
      const fixed = await service.save(owner.id, 'Estática', {
        members: [...members, members[0]],
      });
      expect(await service.preview(owner.id, fixed.rules)).toMatchObject({
        contacts: 251,
        eligibleRecipients: 1,
      });
      const outsider = await prisma.manualCustomer.findFirstOrThrow({
        where: { tenantId: other.id },
      });
      await expect(
        service.save(owner.id, 'Ajena', { members: [`manual-${outsider.id}`] }),
      ).rejects.toMatchObject({ status: 400 });
      const search = await app.inject({
        method: 'GET',
        url: url + '/customers?q=Cliente%20de%20lote&page=2',
        headers,
      });
      expect(search.statusCode).toBe(200);
      const page = search.json<{
        page: number;
        total: number;
        items: { name: string }[];
      }>();
      expect(page).toMatchObject({ page: 2, total: 250 });
      expect(page.items).toContainEqual(
        expect.objectContaining({ name: 'Cliente de lote' }),
      );
    } finally {
      await prisma.tenant.deleteMany({ where: { slug: { in: slugs } } });
    }
  }, 30000);
});
