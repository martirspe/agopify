import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { createHmac, randomUUID } from 'node:crypto';
import { ChannelsController } from '../src/channels/channels.controller';
import { ChannelsService } from '../src/channels/channels.service';
import { WhatsAppManualService } from '../src/channels/whatsapp-manual.service';
import { WhatsAppSignupService } from '../src/channels/whatsapp-signup.service';
import { ChannelCredentialsService } from '../src/channels/channel-credentials.service';
import { MetaSignupClient } from '../src/channels/meta-signup.client';
import { MetaInstagramClient } from '../src/channels/meta-instagram.client';
import { ConversationsService } from '../src/conversations/conversations.service';
import { ConfigService } from '@nestjs/config';
import { PlanLimitsService } from '../src/billing/plan-limits.service';
import { MetaWhatsAppClient } from '../src/channels/meta-whatsapp.client';
import { MarketingTemplateCatalogController } from '../src/marketing/marketing-template-catalog.controller';
import { MarketingTemplateCatalogService } from '../src/marketing/marketing-template-catalog.service';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Marketing WhatsApp template catalog (HTTP and isolated PostgreSQL)', () => {
  const prisma = new PrismaService();
  const secret = 'fixture-signature-key';
  const ingest = jest.fn();
  const list = jest.fn<
    ReturnType<MetaWhatsAppClient['listMessageTemplateCatalog']>,
    Parameters<MetaWhatsAppClient['listMessageTemplateCatalog']>
  >();
  let app: NestFastifyApplication;
  let tenantId: string;

  beforeAll(async () => {
    const [database] = await prisma.$queryRaw<
      { name: string }[]
    >`SELECT current_database() AS name`;
    expect(database.name).toBe('agopify_test');
    const module = await Test.createTestingModule({
      controllers: [MarketingTemplateCatalogController, ChannelsController],
      providers: [
        MarketingTemplateCatalogService,
        ChannelsService,
        WhatsAppManualService,
        {
          provide: ConfigService,
          useValue: {
            get: (key: string) =>
              key === 'META_APP_SECRET' ? secret : undefined,
          },
        },
        {
          provide: ChannelCredentialsService,
          useValue: { open: () => secret },
        },
        { provide: WhatsAppSignupService, useValue: {} },
        { provide: MetaSignupClient, useValue: {} },
        { provide: MetaInstagramClient, useValue: {} },
        {
          provide: ConversationsService,
          useValue: { ingestInboundWhatsApp: ingest },
        },
        PlanLimitsService,
        { provide: PrismaService, useValue: prisma },
        {
          provide: MetaWhatsAppClient,
          useValue: { listMessageTemplateCatalog: list },
        },
      ],
    }).compile();
    const adapter = new FastifyAdapter();
    adapter.getInstance().addHook('preHandler', (request, _reply, done) => {
      Object.assign(request, {
        user: {
          tenantId,
          userId: 'fixture',
          membershipRole: request.headers['x-fixture-role'] ?? 'OWNER',
        },
      });
      done();
    });
    app = module.createNestApplication<NestFastifyApplication>(adapter, {
      rawBody: true,
    });
    await app.init();
    await adapter.getInstance().ready();
  });

  beforeEach(() => {
    list.mockReset();
    ingest.mockClear();
  });

  afterAll(async () => {
    await app?.close();
    await prisma.$disconnect();
  });

  it('orders signed status and quality events independently across a concurrent sync', async () => {
    const slug = randomUUID();
    const tenant = await prisma.tenant.create({
      data: { name: slug, slug, planTier: 'GROW', planTrial: false },
    });
    tenantId = tenant.id;
    const wabaId = '86321';
    const template = {
      id: '42',
      name: 'order_ready',
      language: 'es',
      category: 'UTILITY',
      status: 'PENDING',
    };
    const time = Math.floor(Date.now() / 1000);
    const send = (
      event:
        | string
        | { new_quality_score: string; previous_quality_score: string }
        | { new_category: string },
      offset: number,
      path = '',
      signature = 'valid',
      account = wabaId,
    ) => {
      const payload = JSON.stringify({
        object: 'whatsapp_business_account',
        entry: [
          {
            id: account,
            time: time + offset,
            changes: [
              {
                field:
                  typeof event === 'string'
                    ? 'message_template_status_update'
                    : 'new_category' in event
                      ? 'template_category_update'
                      : 'message_template_quality_update',
                value: {
                  ...(typeof event === 'string'
                    ? { event, reason: 'INVALID_FORMAT' }
                    : event),
                  message_template_id: 42,
                  message_template_name: template.name,
                  message_template_language: template.language,
                },
              },
            ],
          },
        ],
      });
      const hash = createHmac('sha256', secret).update(payload).digest('hex');
      return app.inject({
        method: 'POST',
        url: '/webhooks/meta/whatsapp' + path,
        payload,
        headers: {
          'content-type': 'application/json',
          ...(signature !== 'missing' && {
            'x-hub-signature-256':
              'sha256=' + (signature === 'valid' ? hash : 'bad'),
          }),
        },
      });
    };
    const read = () =>
      prisma.marketingTemplateCatalog.findUniqueOrThrow({
        where: { tenantId_wabaId: { tenantId, wabaId } },
      });
    try {
      const sender = await prisma.channel.create({
        data: {
          tenantId,
          type: 'WHATSAPP',
          healthStatus: 'CONNECTED',
          externalId: '8742',
          metadata: { wabaId, phoneNumberId: '8742', accessToken: 'fixture' },
        },
      });
      await prisma.marketingTemplateCatalog.create({
        data: {
          tenantId,
          wabaId,
          templates: [template],
          syncedAt: new Date((time - 30) * 1000),
          syncStartedAt: new Date((time - 30) * 1000),
        },
      });
      await prisma.marketingTemplateReviewSubmission.createMany({
        data: ['SIMULATED', 'REMOTE'].map((mode) => ({
          tenantId,
          wabaId,
          draftId: 'fixture',
          revision: 1,
          submissionKey: mode,
          mode: mode as 'SIMULATED' | 'REMOTE',
          status: 'PENDING',
          remoteTemplateId: '42',
          requestSnapshot: { name: template.name, language: template.language },
          submittedAt: new Date((time - 20) * 1000),
        })),
      });
      const quality = (new_quality_score: string) => ({
        new_quality_score,
        previous_quality_score: 'GREEN',
      });
      expect((await send(quality('RED'), 0, '', 'bad')).statusCode).toBe(401);
      await send(quality('INVALID'), 0);
      await send(quality('RED'), 0, '', 'valid', '777');
      expect(
        await prisma.marketingTemplateQuality.count({ where: { tenantId } }),
      ).toBe(0);
      expect((await send('APPROVED', 0, '', 'missing')).statusCode).toBe(401);
      expect((await send('APPROVED', 0, '', 'bad')).statusCode).toBe(401);
      await send('APPROVED', 0, '', 'valid', '777');
      await send('UNKNOWN', 0);
      expect((await read()).templates).toEqual([template]);
      const responses = await Promise.all([
        send('REJECTED', -2),
        send('REJECTED', -2),
      ]);
      expect(responses.map((response) => response.statusCode)).toEqual([
        201, 201,
      ]);
      const first = await prisma.marketingTemplateStatus.findFirstOrThrow({
        where: { tenantId },
      });
      await send('APPROVED', -3);
      await send('APPROVED', -2);
      expect(
        await prisma.marketingTemplateStatus.findMany({ where: { tenantId } }),
      ).toEqual([first]);
      expect((await read()).templates).toEqual([
        { ...template, status: 'REJECTED', rejected_reason: 'INVALID_FORMAT' },
      ]);
      expect(
        await prisma.marketingTemplateReviewSubmission.findMany({
          where: { tenantId },
          select: { mode: true, status: true },
          orderBy: { mode: 'asc' },
        }),
      ).toEqual([
        { mode: 'SIMULATED', status: 'PENDING' },
        { mode: 'REMOTE', status: 'REJECTED' },
      ]);
      await send('APPROVED', -1);
      expect((await read()).templates).toEqual([
        { ...template, status: 'APPROVED' },
      ]);

      await Promise.all([
        send(quality('YELLOW'), -5),
        send(quality('YELLOW'), -5),
      ]);
      const savedQuality =
        await prisma.marketingTemplateQuality.findFirstOrThrow({
          where: { tenantId },
        });
      await send(quality('GREEN'), -6);
      await send(quality('GREEN'), -5);
      await send(quality('YELLOW'), -5);
      expect(
        await prisma.marketingTemplateQuality.findMany({ where: { tenantId } }),
      ).toEqual([savedQuality]);
      expect((await read()).templates).toEqual([
        { ...template, status: 'APPROVED', quality_score: { score: 'YELLOW' } },
      ]);
      await send(quality('GREEN'), -4);
      expect((await read()).templates).toEqual([
        { ...template, status: 'APPROVED', quality_score: { score: 'GREEN' } },
      ]);

      await prisma.channel.update({
        where: { id: sender.id },
        data: {
          metadata: {
            wabaId,
            phoneNumberId: '8742',
            accessToken: 'fixture',
            onboarding: 'MANUAL',
            appSecretEnc: 'fixture',
          },
        },
      });
      await send('DISABLED', 0);
      await send(quality('RED'), 0);
      expect((await read()).templates).toEqual([
        { ...template, status: 'APPROVED', quality_score: { score: 'GREEN' } },
      ]);
      const manual = '/manual/' + sender.id;
      await send('DISABLED', 0, manual, 'valid', '999');
      await send(quality('RED'), 0, manual, 'valid', '999');
      expect((await read()).templates).toEqual([
        { ...template, status: 'APPROVED', quality_score: { score: 'GREEN' } },
      ]);
      expect(
        (await send({ new_category: 'MARKETING' }, 0, manual, 'bad'))
          .statusCode,
      ).toBe(401);
      await send({ new_category: 'INVALID' }, 0, manual);
      await send({ new_category: 'MARKETING' }, 0, manual, 'valid', '999');
      expect(
        await prisma.marketingTemplateCategoryChange.count({
          where: { tenantId },
        }),
      ).toBe(0);
      list.mockImplementationOnce(async () => {
        expect((await send('PAUSED', 0, manual)).statusCode).toBe(201);
        expect((await send(quality('RED'), 0, manual)).statusCode).toBe(201);
        await Promise.all([
          send({ new_category: 'MARKETING' }, 0, manual),
          send({ new_category: 'MARKETING' }, 0, manual),
        ]);
        return { ok: true, templates: [{ ...template, status: 'APPROVED' }] };
      });
      const sync = await app.inject({
        method: 'POST',
        url: '/marketing/whatsapp/' + sender.id + '/templates/sync',
      });
      expect(sync.statusCode).toBe(200);
      expect((await read()).templates).toEqual([
        {
          ...template,
          category: 'MARKETING',
          status: 'PAUSED',
          quality_score: { score: 'RED' },
        },
      ]);
      await send('APPROVED', -1, manual);
      await send(quality('GREEN'), -1, manual);
      const category =
        await prisma.marketingTemplateCategoryChange.findFirstOrThrow({
          where: { tenantId },
        });
      await send({ new_category: 'UTILITY' }, -1, manual);
      await send({ new_category: 'MARKETING' }, 0, manual);
      expect(
        await prisma.marketingTemplateCategoryChange.findMany({
          where: { tenantId },
        }),
      ).toEqual([category]);
      expect((await read()).templates).toEqual([
        {
          ...template,
          category: 'MARKETING',
          status: 'PAUSED',
          quality_score: { score: 'RED' },
        },
      ]);
      expect(ingest).not.toHaveBeenCalled();
    } finally {
      await prisma.tenant.delete({ where: { id: tenantId } });
    }
  }, 30000);

  it('synchronizes a scoped WABA snapshot and preserves it on errors and stale responses', async () => {
    const slugs = [randomUUID(), randomUUID()].map((id) => `templates-${id}`);
    try {
      const [owner, other] = await Promise.all(
        slugs.map((slug) =>
          prisma.tenant.create({
            data: { name: slug, slug, planTier: 'GROW', planTrial: false },
          }),
        ),
      );
      tenantId = owner.id;
      const [sender, sibling, foreign] = await Promise.all(
        [owner.id, owner.id, other.id].map((id, index) =>
          prisma.channel.create({
            data: {
              tenantId: id,
              type: 'WHATSAPP',
              healthStatus: 'CONNECTED',
              externalId: String(index + 100),
              metadata: {
                phoneNumberId: String(index + 100),
                wabaId: '123',
                accessToken: 'synthetic',
              },
            },
          }),
        ),
      );
      const url = (channelId: string) =>
        `/marketing/whatsapp/${channelId}/templates`;
      const sync = () =>
        app.inject({ method: 'POST', url: `${url(sender.id)}/sync` });
      expect(
        (
          await app.inject({
            method: 'POST',
            url: `${url(sender.id)}/sync`,
            headers: { 'x-fixture-role': 'AGENT' },
          })
        ).statusCode,
      ).toBe(403);
      expect(
        (await app.inject({ method: 'POST', url: `${url(foreign.id)}/sync` }))
          .statusCode,
      ).toBe(404);
      expect(list).not.toHaveBeenCalled();
      expect(
        (
          await app.inject({ method: 'GET', url: url(sender.id) })
        ).json<unknown>(),
      ).toMatchObject({ templates: [], syncedAt: null });

      const template = {
        id: '7',
        name: 'offer',
        language: 'es',
        category: 'MARKETING',
        status: 'PAUSED',
      };
      list.mockResolvedValueOnce({ ok: true, templates: [template] });
      expect((await sync()).statusCode).toBe(200);
      expect(list).toHaveBeenCalledWith({
        wabaId: '123',
        phoneNumberId: '100',
        accessToken: 'synthetic',
        appSecretEnc: undefined,
      });
      const catalog = await app.inject({ method: 'GET', url: url(sibling.id) });
      expect(catalog.json<unknown>()).toMatchObject({
        templates: [template],
        capabilities: { liveDispatch: false },
      });
      expect(catalog.payload).not.toContain('synthetic');
      const payload = JSON.stringify({
        object: 'whatsapp_business_account',
        entry: [
          {
            id: '123',
            time: Math.floor(Date.now() / 1000),
            changes: [
              {
                field: 'message_template_status_update',
                value: {
                  event: 'APPROVED',
                  message_template_id: '7',
                  message_template_name: 'offer',
                  message_template_language: 'es',
                },
              },
            ],
          },
        ],
      });
      await app.inject({
        method: 'POST',
        url: '/webhooks/meta/whatsapp',
        payload,
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256':
            'sha256=' +
            createHmac('sha256', secret).update(payload).digest('hex'),
        },
      });
      expect(
        await prisma.marketingTemplateStatus.count({ where: { tenantId } }),
      ).toBe(0);
      tenantId = other.id;
      expect(
        (
          await app.inject({ method: 'GET', url: url(foreign.id) })
        ).json<unknown>(),
      ).toMatchObject({ templates: [], syncedAt: null });
      tenantId = owner.id;

      list.mockResolvedValueOnce({ ok: false, error: 'Meta no disponible.' });
      expect((await sync()).statusCode).toBe(502);
      expect(
        (await app.inject({ method: 'GET', url: url(sender.id) })).payload,
      ).toBe(catalog.payload);

      let finishOlder!: () => void;
      const older = new Promise<void>((resolve) => {
        finishOlder = resolve;
      });
      let signalEntered!: () => void;
      const entered = new Promise<void>((resolve) => {
        signalEntered = resolve;
      });
      list.mockImplementationOnce(() => {
        signalEntered();
        return older.then(() => ({ ok: true as const, templates: [template] }));
      });
      const original = sync();
      await entered;
      list.mockResolvedValueOnce({ ok: true, templates: [] });
      try {
        expect((await sync()).statusCode).toBe(200);
      } finally {
        finishOlder();
        await original;
      }
      expect(
        (
          await app.inject({ method: 'GET', url: url(sender.id) })
        ).json<unknown>(),
      ).toMatchObject({ templates: [] });
      expect(
        await prisma.marketingTemplateCatalog.count({ where: { tenantId } }),
      ).toBe(1);
    } finally {
      await prisma.tenant.deleteMany({ where: { slug: { in: slugs } } });
    }
  });
});
