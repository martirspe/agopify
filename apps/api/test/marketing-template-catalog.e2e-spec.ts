import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { PlanLimitsService } from '../src/billing/plan-limits.service';
import { MetaWhatsAppClient } from '../src/channels/meta-whatsapp.client';
import { MarketingTemplateCatalogController } from '../src/marketing/marketing-template-catalog.controller';
import { MarketingTemplateCatalogService } from '../src/marketing/marketing-template-catalog.service';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Marketing WhatsApp template catalog (HTTP and isolated PostgreSQL)', () => {
  const prisma = new PrismaService();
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
      controllers: [MarketingTemplateCatalogController],
      providers: [
        MarketingTemplateCatalogService,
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
    app = module.createNestApplication<NestFastifyApplication>(adapter);
    await app.init();
    await adapter.getInstance().ready();
  });

  afterAll(async () => {
    await app?.close();
    await prisma.$disconnect();
  });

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
