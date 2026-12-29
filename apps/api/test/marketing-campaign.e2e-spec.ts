import { ValidationPipe } from '@nestjs/common';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import Redis from 'ioredis';
import { Queue } from 'bullmq';
import { PlanLimitsService } from '../src/billing/plan-limits.service';
import { MarketingCampaignController } from '../src/marketing/marketing-campaign.controller';
import { MarketingCampaignService } from '../src/marketing/marketing-campaign.service';
import { PrismaService } from '../src/prisma/prisma.service';

import { ConfigService } from '@nestjs/config';
import { MetaWhatsAppClient } from '../src/channels/meta-whatsapp.client';
import { CustomersService } from '../src/customers/customers.service';
import { MarketingAudienceService } from '../src/marketing/marketing-audience.service';
import { MarketingConsentRetentionService } from '../src/marketing/marketing-consent-retention.service';
import { MarketingControlsService } from '../src/marketing/marketing-controls.service';
import { MarketingTemplateCatalogService } from '../src/marketing/marketing-template-catalog.service';
import { recordWhatsAppConsent } from '../src/marketing/whatsapp-consent';

import { setTimeout as wait } from 'node:timers/promises';
import { ConversionInfrastructure } from '../src/conversion/conversion-infrastructure.service';
import { MarketingCampaignSimulationWorker } from '../src/marketing/marketing-campaign-simulation.worker';

describe('Marketing campaign drafts (isolated PostgreSQL)', () => {
  const prisma = new PrismaService();
  const url = '/marketing/campaigns';
  let app: NestFastifyApplication;
  let campaigns: MarketingCampaignService;
  let audiences: MarketingAudienceService;

  beforeAll(async () => {
    const [database] = await prisma.$queryRaw<
      { name: string }[]
    >`SELECT current_database() AS name`;
    expect(database.name).toBe('agopify_test');
    const limits = new PlanLimitsService(prisma);
    const config = new ConfigService({ MARKETING_WHATSAPP_ENABLED: 'false' });
    const meta = {
      listMessageTemplateCatalog: () => {
        throw new Error('Remote catalog access is forbidden in the fixture');
      },
    } as unknown as MetaWhatsAppClient;
    audiences = new MarketingAudienceService(
      prisma,
      new CustomersService(prisma),
      limits,
      new MarketingConsentRetentionService(config, prisma),
    );
    campaigns = new MarketingCampaignService(
      prisma,
      limits,
      audiences,
      new MarketingTemplateCatalogService(prisma, limits, meta),
      new MarketingControlsService(config, prisma, limits),
    );
    const module = await Test.createTestingModule({
      controllers: [MarketingCampaignController],
      providers: [{ provide: MarketingCampaignService, useValue: campaigns }],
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
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }),
    );
    await app.init();
    await adapter.getInstance().ready();
  });

  afterAll(async () => {
    await app?.close();
    await prisma.$disconnect();
  });

  it('simulates the saved selection with sender-specific consent and current local template status', async () => {
    const [tenant, other] = await Promise.all(
      [randomUUID(), randomUUID()].map((slug) =>
        prisma.tenant.create({
          data: {
            slug,
            name: slug,
            planTier: 'GROW',
            planTrial: false,
            marketingPaused: false,
          },
        }),
      ),
    );
    const headers = { 'x-fixture-tenant': tenant.id };
    try {
      const makeSender = (
        tenantId: string,
        externalId: string,
        wabaId: string,
      ) =>
        prisma.channel.create({
          data: {
            tenantId,
            type: 'WHATSAPP',
            healthStatus: 'CONNECTED',
            marketingPaused: false,
            externalId,
            metadata: {
              accessToken: 'synthetic',
              phoneNumberId: externalId,
              wabaId,
            },
          },
        });
      const [sender, secondary, foreign] = await Promise.all([
        makeSender(tenant.id, '101', '201'),
        makeSender(tenant.id, '102', '202'),
        makeSender(other.id, '103', '203'),
      ]);
      for (const [index, channel] of [sender, secondary].entries()) {
        const threadId = '5190000000' + index;
        const conversation = await prisma.conversation.create({
          data: {
            tenantId: tenant.id,
            channelId: channel.id,
            externalThreadId: threadId,
            contactName: 'Fixture',
          },
        });
        await recordWhatsAppConsent(prisma, {
          tenantId: tenant.id,
          threadId,
          conversationId: conversation.id,
          receivedAt: Date.now(),
          messageId: randomUUID(),
          text: 'Acepto recibir promociones por WhatsApp',
        });
      }
      const rules = { all: [{ field: 'name', value: 'Fixture' }] };
      const [audience, foreignAudience] = await Promise.all([
        prisma.marketingAudience.create({
          data: { tenantId: tenant.id, name: 'Fixture', rules },
        }),
        prisma.marketingAudience.create({
          data: { tenantId: other.id, name: 'Ajena', rules },
        }),
      ]);
      const template = {
        id: 'template-1',
        name: 'promo',
        language: 'es',
        status: 'APPROVED',
        category: 'MARKETING',
        components: [{ type: 'BODY', text: 'Promoción de prueba' }],
      };
      const alternative = {
        ...template,
        id: 'template-2',
        name: 'promo_b',
        components: [{ type: 'BODY', text: 'Promoción alternativa' }],
      };
      await prisma.marketingTemplateCatalog.create({
        data: {
          tenantId: tenant.id,
          wabaId: '201',
          templates: [template, alternative],
          syncedAt: new Date(),
          syncStartedAt: new Date(),
        },
      });
      const payload = {
        name: 'Simulada',
        objective: 'PROMOTE_PRODUCTS',
        senderId: sender.id,
        audienceId: audience.id,
        templateId: template.id,
      };
      for (const invalid of [
        { senderId: foreign.id },
        { audienceId: foreignAudience.id },
        { senderId: secondary.id },
      ]) {
        const response = await app.inject({
          method: 'POST',
          url,
          headers,
          payload: { ...payload, ...invalid },
        });
        expect(response.statusCode).toBe(404);
      }
      const created = await app.inject({
        method: 'POST',
        url,
        headers,
        payload,
      });
      expect(created.statusCode).toBe(201);
      const campaign = created.json<{ id: string; revision: number }>();
      const detail = url + '/' + campaign.id;
      const experiment = { templateId: alternative.id, controlPercent: 20 };
      const saveExperiment = (configuration: typeof experiment) =>
        app.inject({
          method: 'POST',
          url,
          headers,
          payload: { ...payload, experiment: configuration },
        });
      expect(
        (await saveExperiment({ ...experiment, templateId: template.id }))
          .statusCode,
      ).toBe(400);
      expect(
        (await saveExperiment({ ...experiment, templateId: 'unknown' }))
          .statusCode,
      ).toBe(400);
      expect(
        (await saveExperiment({ ...experiment, controlPercent: 15 }))
          .statusCode,
      ).toBe(400);
      const savedRun = await saveExperiment(experiment);
      expect(savedRun.statusCode).toBe(201);
      const savedExperiment = savedRun.json<{ id: string; revision: number }>();
      const experimentUrl = `${url}/${savedExperiment.id}`;
      const savedPreview = await app.inject({
        method: 'POST',
        url: `${experimentUrl}/simulate`,
        headers,
        payload: {
          revision: savedExperiment.revision,
          experimentControlPercent: 0,
        },
      });
      expect(savedPreview.json()).toMatchObject({
        valid: true,
        experiment: {
          templateIdA: template.id,
          templateIdB: alternative.id,
          controlPercent: 20,
          variantBPreview: { body: 'Promoción alternativa' },
        },
        dispatch: { decision: 'DENY' },
      });
      const updateExperiment = (
        revision: number,
        edits: Record<string, unknown>,
      ) =>
        app.inject({
          method: 'PUT',
          url: experimentUrl,
          headers,
          payload: { ...payload, revision, ...edits },
        });
      const preserved = await updateExperiment(savedExperiment.revision, {
        name: 'Renombrada',
      });
      expect(preserved.json()).toMatchObject({
        revision: 2,
        experimentTemplateId: alternative.id,
        experimentControlPercent: 20,
      });
      expect(
        (await updateExperiment(savedExperiment.revision, { experiment: null }))
          .statusCode,
      ).toBe(409);
      await prisma.marketingTemplateCatalog.updateMany({
        where: { tenantId: tenant.id, wabaId: '201' },
        data: { templates: [template, { ...alternative, status: 'PAUSED' }] },
      });
      const blockedExperiment = await app.inject({
        method: 'POST',
        url: `${experimentUrl}/simulate`,
        headers,
        payload: { revision: 2 },
      });
      expect(blockedExperiment.json()).toMatchObject({
        valid: false,
        issues: [{ code: 'EXPERIMENT_TEMPLATE_NOT_ELIGIBLE' }],
        dispatch: { decision: 'DENY' },
      });
      expect(
        (await updateExperiment(2, { experiment: null })).json(),
      ).toMatchObject({
        revision: 3,
        experimentTemplateId: null,
        experimentControlPercent: null,
      });
      await prisma.marketingCampaign.delete({
        where: { id: savedExperiment.id },
      });
      const simulate = (
        revision: number,
        experimentControlPercent?: number,
        requestHeaders = headers,
      ) =>
        app.inject({
          method: 'POST',
          url: detail + '/simulate',
          headers: requestHeaders,
          payload: { revision, experimentControlPercent },
        });
      expect((await simulate(2)).statusCode).toBe(409);
      const result = await simulate(campaign.revision);
      expect(result.statusCode).toBe(200);
      expect(result.json<unknown>()).toMatchObject({
        mode: 'SIMULATED',
        valid: true,
        revision: 1,
        issues: [],
        audience: { revision: 1, selected: 2, eligible: 1, excluded: 1 },
        dispatch: { decision: 'DENY', reason: 'DISPATCH_DISABLED' },
      });
      const experimentPreview = (await simulate(campaign.revision, 0)).json<{
        experiment: {
          sampleSize: number;
          counts: { A: number; B: number; CONTROL: number };
        };
      }>();
      expect(experimentPreview.experiment.sampleSize).toBe(1);
      const { A, B, CONTROL } = experimentPreview.experiment.counts;
      expect(A + B).toBe(1);
      expect(CONTROL).toBe(0);
      expect(
        (await simulate(campaign.revision, 0)).json<typeof experimentPreview>()
          .experiment,
      ).toEqual(experimentPreview.experiment);
      expect((await simulate(campaign.revision, 15)).statusCode).toBe(400);
      expect(
        (
          await simulate(campaign.revision, 10, {
            'x-fixture-tenant': other.id,
          })
        ).statusCode,
      ).toBe(404);
      expect(
        await prisma.marketingCampaignSimulation.count({
          where: { campaignId: campaign.id },
        }),
      ).toBe(0);
      await prisma.channel.updateMany({
        where: { id: sender.id, tenantId: tenant.id },
        data: { marketingPaused: true },
      });
      const paused = (await simulate(1, 10)).json<Record<string, unknown>>();
      expect(paused).not.toHaveProperty('experiment');
      expect(paused).toMatchObject({
        valid: false,
        issues: [{ code: 'MARKETING_PAUSED' }],
        dispatch: { decision: 'DENY' },
      });
      await prisma.channel.updateMany({
        where: { id: sender.id, tenantId: tenant.id },
        data: { marketingPaused: false },
      });
      await prisma.marketingTemplateCatalog.updateMany({
        where: { tenantId: tenant.id, wabaId: '201' },
        data: {
          templates: [
            {
              ...template,
              status: 'PAUSED',
              components: [{ type: 'BODY', text: 'Hola {{1}}' }],
            },
          ],
        },
      });
      const blocked = (await simulate(1)).json<{
        valid: boolean;
        issues: { code: string }[];
      }>();
      expect(blocked.valid).toBe(false);
      expect(blocked.issues.map(({ code }) => code)).toEqual([
        'TEMPLATE_NOT_ELIGIBLE',
        'TEMPLATE_VARIABLES_REQUIRED',
      ]);
      expect(
        await prisma.marketingAudienceSnapshot.count({
          where: { tenantId: tenant.id },
        }),
      ).toBe(0);
      const configuredTemplate = {
        ...template,
        status: 'APPROVED',
        components: [
          { type: 'HEADER', format: 'IMAGE' },
          {
            type: 'BODY',
            text: 'Hola {{cliente}}, usa {{codigo}}. Tu código es {{codigo}}.',
          },
          {
            type: 'BUTTONS',
            buttons: [
              { type: 'QUICK_REPLY', text: 'Ver después' },
              {
                type: 'URL',
                text: 'Ver oferta',
                url: 'https://shop.example.test/oferta/{{1}}',
              },
            ],
          },
        ],
      };
      await prisma.marketingTemplateCatalog.updateMany({
        where: { tenantId: tenant.id, wabaId: '201' },
        data: { templates: [configuredTemplate] },
      });
      const requirementsUrl = url + '/content-requirements';
      const query = { senderId: sender.id, templateId: template.id };
      const requirements = await app.inject({
        method: 'GET',
        url: requirementsUrl,
        headers,
        query,
      });
      expect(requirements.statusCode).toBe(200);
      expect(requirements.json<unknown>()).toMatchObject({
        mediaFormat: 'IMAGE',
        supported: true,
        variables: [
          { key: 'BODY:cliente', kind: 'TEXT' },
          { key: 'BODY:codigo', kind: 'TEXT' },
          { key: 'BUTTON:1:1', kind: 'URL_SUFFIX' },
        ],
      });
      const foreignRequirements = await app.inject({
        method: 'GET',
        url: requirementsUrl,
        query,
        headers: { 'x-fixture-tenant': other.id },
      });
      expect(foreignRequirements.statusCode).toBe(404);
      const incomplete = (await simulate(1)).json<unknown>();
      expect(incomplete).toMatchObject({
        valid: false,
        preview: null,
        issues: [
          { code: 'TEMPLATE_VARIABLES_REQUIRED' },
          { code: 'TEMPLATE_MEDIA_REQUIRED' },
        ],
      });
      const templateVariables = [
        { key: 'BODY:cliente', value: 'Cliente de prueba' },
        { key: 'BODY:codigo', value: 'TEST-123' },
        { key: 'BUTTON:1:1', value: 'oferta-sintetica' },
      ];
      const schedule = {
        localDateTime: '2099-07-15T23:30',
        timeZone: 'America/Lima',
      };
      const scheduledAt = '2099-07-16T04:30:00.000Z';
      const configuration = {
        budgetCents: 25,
        schedule,
        name: 'Simulada',
        objective: 'PROMOTE_PRODUCTS',
        templateVariables,
        headerMediaFormat: 'IMAGE',
        headerMediaUrl: 'https://assets.example.test/banner.png',
      };
      const content = { ...configuration, revision: 1 };
      for (const invalid of [
        {
          schedule: {
            ...schedule,
            quietHours: { start: '20:00', end: '20:00' },
          },
        },
        { schedule: { ...schedule, window: { start: '24:00', end: '06:00' } } },
        { schedule: { ...schedule, window: { start: '09:00' } } },
        { schedule: { ...schedule, recurrence: 'DAILY' } },
        {
          schedule: {
            ...schedule,
            recurrence: 'WEEKLY',
            remainingOccurrences: 1,
          },
        },
        {
          schedule: {
            ...schedule,
            recurrence: 'MONTHLY',
            remainingOccurrences: 366,
          },
        },
        { schedule: { ...schedule, remainingOccurrences: 2 } },
        { frequencyLimit: 0 },
        { frequencyLimit: 101 },
        { frequencyLimit: 1.5 },
        { budgetCents: -1 },
        { budgetCents: 0.25 },
        { budgetCents: 2147483648 },
        { budgetCents: '25' },
        { schedule: { ...schedule, localDateTime: '2099-02-30T10:00' } },
        { schedule: { ...schedule, timeZone: 'America/Inventada' } },
        { schedule: { localDateTime: '2000-01-01T10:00', timeZone: 'UTC' } },
        { headerMediaUrl: 'http://assets.example.test/banner.png' },
        { templateVariables: [...templateVariables, templateVariables[0]] },
        {
          templateVariables: [
            { key: 'BODY:cliente', value: 'Cliente', extra: true },
          ],
        },
      ]) {
        const response = await app.inject({
          method: 'PUT',
          url: detail,
          headers,
          payload: { ...content, ...invalid },
        });
        expect(response.statusCode).toBe(400);
      }
      const wrong = await app.inject({
        method: 'PUT',
        url: detail,
        headers,
        payload: {
          ...content,
          headerMediaFormat: 'VIDEO',
          templateVariables: [
            ...templateVariables.slice(0, 2),
            { key: 'BUTTON:1:1', value: 'otra/ruta' },
          ],
        },
      });
      expect(wrong.statusCode).toBe(200);
      expect((await simulate(2)).json<unknown>()).toMatchObject({
        valid: false,
        preview: null,
        issues: [
          { code: 'TEMPLATE_VARIABLES_INVALID' },
          { code: 'TEMPLATE_MEDIA_INVALID' },
        ],
      });
      const configured = await app.inject({
        method: 'PUT',
        url: detail,
        headers,
        payload: { ...content, revision: 2 },
      });
      expect(configured.statusCode).toBe(200);
      expect(configured.json<unknown>()).toMatchObject({
        revision: 3,
        status: 'DRAFT',
        templateVariables,
        headerMediaFormat: 'IMAGE',
        headerMediaUrl: content.headerMediaUrl,
        scheduledAt,
        scheduleLocalDateTime: schedule.localDateTime,
        scheduleTimeZone: schedule.timeZone,
        budgetCents: 25,
      });
      expect((await simulate(3)).json<unknown>()).toMatchObject({
        valid: true,
        schedule: { ...schedule, scheduledAt },
        cost: {
          source: 'SYNTHETIC',
          currency: 'PEN',
          budgetCents: 25,
          remainingCents: 0,
          exceedsBudget: false,
          estimate: { unitCents: 25, recipients: 1, totalCents: 25 },
        },
        issues: [],
        preview: {
          body: 'Hola Cliente de prueba, usa TEST-123. Tu código es TEST-123.',
          mediaFormat: 'IMAGE',
        },
        dispatch: { decision: 'DENY', reason: 'DISPATCH_DISABLED' },
      });

      const executionUrl = detail + '/simulated-executions';
      const execute = (revision: number) =>
        app.inject({
          method: 'POST',
          url: executionUrl,
          headers,
          payload: { revision },
        });
      const tooEarly = await execute(3);
      expect(tooEarly.statusCode).toBe(409);
      expect(tooEarly.json<unknown>()).toMatchObject({
        code: 'CAMPAIGN_NOT_DUE',
      });
      expect(
        await prisma.marketingCampaignSimulation.count({
          where: { tenantId: tenant.id },
        }),
      ).toBe(0);
      const dueAt = '2000-01-01T10:00:00.000Z';
      await prisma.marketingCampaign.updateMany({
        where: { tenantId: tenant.id, id: campaign.id },
        data: {
          scheduledAt: new Date(dueAt),
          scheduleLocalDateTime: '2000-01-01T10:00',
          scheduleTimeZone: 'UTC',
        },
      });
      const separate = await app.inject({
        method: 'POST',
        url,
        headers,
        payload: { ...payload, schedule },
      });
      expect(separate.statusCode).toBe(201);
      const pendingId = separate.json<{ id: string }>().id;
      const pendingUrl = url + '/' + pendingId;
      const control = (
        action: string,
        revision: number,
        requestHeaders = headers,
      ) =>
        app.inject({
          method: 'POST',
          url: pendingUrl + '/simulation-control',
          headers: requestHeaders,
          payload: { action, revision },
        });
      expect(
        (await control('pause', 1, { 'x-fixture-tenant': other.id }))
          .statusCode,
      ).toBe(404);
      expect(
        (await control('pause', 1, { ...headers, 'x-fixture-role': 'AGENT' }))
          .statusCode,
      ).toBe(403);
      await prisma.marketingCampaign.updateMany({
        where: { tenantId: tenant.id, id: pendingId },
        data: {
          scheduledAt: new Date(dueAt),
          scheduleLocalDateTime: '2000-01-01T10:00',
          scheduleTimeZone: 'UTC',
        },
      });
      const preview = audiences.previewForSender.bind(audiences);
      const duringExecution = jest
        .spyOn(audiences, 'previewForSender')
        .mockImplementationOnce(async (...args) => {
          const result = await preview(...args);
          expect((await control('pause', 1)).statusCode).toBe(200);
          return result;
        });
      const runPending = (revision: number) =>
        app.inject({
          method: 'POST',
          url: pendingUrl + '/simulated-executions',
          headers,
          payload: { revision },
        });
      expect((await runPending(1)).statusCode).toBe(409);
      duringExecution.mockRestore();
      expect((await runPending(2)).statusCode).toBe(409);
      const cancelled = await control('cancel', 2);
      expect(cancelled.statusCode).toBe(200);
      expect(cancelled.json<unknown>()).toMatchObject({
        status: 'CANCELLED',
        revision: 3,
      });
      expect((await control('retry', 3)).statusCode).toBe(409);
      expect((await control('resume', 3)).statusCode).toBe(409);
      expect((await runPending(3)).statusCode).toBe(409);
      expect(
        await prisma.marketingCampaignSimulation.count({
          where: { tenantId: tenant.id, campaignId: pendingId },
        }),
      ).toBe(0);
      expect(
        await prisma.marketingCampaignSimulationJob.count({
          where: { tenantId: tenant.id, campaignId: pendingId },
        }),
      ).toBe(0);
      const [first, duplicate] = await Promise.all([execute(3), execute(3)]);
      expect(first.statusCode).toBe(200);
      expect(duplicate.statusCode).toBe(200);
      const completed = first.json<unknown>();
      expect(duplicate.json<unknown>()).toEqual(completed);
      expect(completed).toMatchObject({
        revision: 3,
        status: 'COMPLETED',
        scheduledAt: dueAt,
        result: {
          mode: 'SIMULATED',
          simulatedRecipients: 1,
          issues: [],
          cost: { source: 'SYNTHETIC', estimate: { totalCents: 25 } },
          dispatch: { decision: 'DENY', reason: 'DISPATCH_DISABLED' },
        },
      });
      const foreignHistory = await app.inject({
        method: 'GET',
        url: executionUrl,
        headers: { 'x-fixture-tenant': other.id },
      });
      expect(foreignHistory.statusCode).toBe(404);
      const unauthorized = await app.inject({
        method: 'POST',
        url: executionUrl,
        headers: { ...headers, 'x-fixture-role': 'AGENT' },
        payload: { revision: 3 },
      });
      expect(unauthorized.statusCode).toBe(403);

      const capped = await app.inject({
        method: 'PUT',
        url: detail,
        headers,
        payload: {
          name: 'Simulada',
          objective: 'PROMOTE_PRODUCTS',
          revision: 3,
          budgetCents: 24,
        },
      });
      expect(capped.statusCode).toBe(200);
      expect((await simulate(4)).json<unknown>()).toMatchObject({
        valid: false,
        issues: [
          { code: 'SCHEDULE_PAST' },
          { code: 'CAMPAIGN_BUDGET_EXCEEDED' },
        ],
        cost: { budgetCents: 24, remainingCents: -1, exceedsBudget: true },
        dispatch: { decision: 'DENY' },
      });
      expect((await execute(3)).statusCode).toBe(409);
      const blockedExecution = await execute(4);
      expect(blockedExecution.statusCode).toBe(200);
      const blockedResult = blockedExecution.json<unknown>();
      expect(blockedResult).toMatchObject({
        revision: 4,
        status: 'BLOCKED',
        result: {
          simulatedRecipients: 0,
          issues: [{ code: 'CAMPAIGN_BUDGET_EXCEEDED' }],
          dispatch: { decision: 'DENY' },
        },
      });
      const history = await app.inject({
        method: 'GET',
        url: executionUrl,
        headers,
      });
      expect(history.json<unknown>()).toEqual([blockedResult, completed]);
      expect(
        await prisma.marketingCampaignSimulation.count({
          where: { tenantId: tenant.id },
        }),
      ).toBe(2);

      const switched = await app.inject({
        method: 'PUT',
        url: detail,
        headers,
        payload: { name: 'Emisor nuevo', senderId: secondary.id, revision: 4 },
      });
      expect(switched.statusCode).toBe(200);
      expect(switched.json<unknown>()).toMatchObject({
        senderId: secondary.id,
        audienceId: audience.id,
        templateId: null,
        templateWabaId: null,
        budgetCents: 24,
        templateVariables: [],
        headerMediaFormat: null,
        headerMediaUrl: null,
        status: 'DRAFT',
      });
      expect(switched.json<unknown>()).toMatchObject({
        scheduledAt: dueAt,
        scheduleTimeZone: 'UTC',
      });
      const expired = (await simulate(5)).json<{
        valid: boolean;
        issues: { code: string }[];
      }>();
      expect(expired.valid).toBe(false);
      expect(expired.issues.map(({ code }) => code)).toContain('SCHEDULE_PAST');
      const cleared = await app.inject({
        method: 'PUT',
        url: detail,
        headers,
        payload: {
          name: 'Sin horario',
          revision: 5,
          schedule: null,
          budgetCents: null,
        },
      });
      expect(cleared.statusCode).toBe(200);
      expect(cleared.json<unknown>()).toMatchObject({
        scheduledAt: null,
        budgetCents: null,
        scheduleLocalDateTime: null,
        scheduleTimeZone: null,
        status: 'DRAFT',
      });

      const createLimited = async (frequencyLimit: number) => {
        const response = await app.inject({
          method: 'POST',
          url,
          headers,
          payload: { ...payload, ...configuration, frequencyLimit },
        });
        expect(response.statusCode).toBe(201);
        const { id } = response.json<{ id: string }>();
        return id;
      };
      for (const [hours, code] of [
        [
          { window: { start: '08:00', end: '18:00' } },
          'SCHEDULE_OUTSIDE_WINDOW',
        ],
        [
          {
            window: { start: '22:00', end: '06:00' },
            quietHours: { start: '23:30', end: '01:00' },
          },
          'SCHEDULE_QUIET_HOURS',
        ],
      ] as const) {
        const saved = await app.inject({
          method: 'POST',
          url,
          headers,
          payload: {
            ...payload,
            ...configuration,
            schedule: { ...schedule, ...hours },
          },
        });
        expect(saved.statusCode).toBe(201);
        const { id } = saved.json<{ id: string }>();
        const preview = await app.inject({
          method: 'POST',
          url: url + '/' + id + '/simulate',
          headers,
          payload: { revision: 1 },
        });
        expect(preview.json<unknown>()).toMatchObject({
          valid: false,
          schedule: hours,
          issues: [{ code }],
        });
        const clearedHours = await app.inject({
          method: 'PUT',
          url: url + '/' + id,
          headers,
          payload: { ...configuration, revision: 1, schedule: null },
        });
        expect(clearedHours.json<unknown>()).toMatchObject({
          windowStart: null,
          windowEnd: null,
          quietStart: null,
          quietEnd: null,
        });
      }
      const firstId = await createLimited(2);
      const secondId = await createLimited(2);
      const run = (id: string, action: 'simulate' | 'simulated-executions') =>
        app.inject({
          method: 'POST',
          url: url + '/' + id + '/' + action,
          headers,
          payload: { revision: 1 },
        });
      const previewResult = await run(firstId, 'simulate');
      expect(previewResult.json<unknown>()).toMatchObject({
        valid: true,
        audience: { frequencyLimit: 2, excludedByFrequency: 0, eligible: 1 },
      });
      const scope = {
        tenantId: tenant.id,
        campaignId: { in: [firstId, secondId] },
      };
      expect(
        await prisma.marketingCampaignSimulationRecipient.count({
          where: scope,
        }),
      ).toBe(0);
      await prisma.marketingCampaign.updateMany({
        where: { tenantId: tenant.id, id: { in: [firstId, secondId] } },
        data: {
          scheduledAt: new Date(dueAt),
          scheduleLocalDateTime: '2000-01-01T10:00',
          scheduleTimeZone: 'UTC',
        },
      });
      const runs = await Promise.all(
        [firstId, secondId].map((id) => run(id, 'simulated-executions')),
      );
      const results = runs.map((r) =>
        r.json<{ status: string; result: unknown }>(),
      );
      expect(results.map((r) => r.status).sort()).toEqual([
        'BLOCKED',
        'COMPLETED',
      ]);
      expect(results.find((r) => r.status === 'BLOCKED')?.result).toMatchObject(
        {
          simulatedRecipients: 0,
          issues: [{ code: 'CAMPAIGN_FREQUENCY_LIMIT' }],
          audience: { excludedByFrequency: 1, eligible: 0 },
          cost: { estimate: { totalCents: 0 } },
        },
      );
      expect(
        await prisma.marketingCampaignSimulationRecipient.count({
          where: scope,
        }),
      ).toBe(1);
      const threadId = '51900000009';
      const conversation = await prisma.conversation.create({
        data: {
          tenantId: tenant.id,
          channelId: sender.id,
          externalThreadId: threadId,
          contactName: 'Fixture',
        },
      });
      await recordWhatsAppConsent(prisma, {
        tenantId: tenant.id,
        threadId,
        conversationId: conversation.id,
        receivedAt: Date.now(),
        messageId: randomUUID(),
        text: 'Acepto recibir promociones por WhatsApp',
      });
      const partialId = await createLimited(2);
      const partial = await run(partialId, 'simulate');
      expect(partial.json<unknown>()).toMatchObject({
        valid: true,
        audience: {
          selected: 3,
          eligible: 1,
          excluded: 2,
          excludedByFrequency: 1,
        },
        cost: { estimate: { totalCents: 25 } },
      });
      await prisma.marketingCampaignSimulationRecipient.updateMany({
        where: { tenantId: tenant.id },
        data: { executedAt: new Date(Date.now() - 86_400_000) },
      });
      expect((await run(partialId, 'simulate')).json<unknown>()).toMatchObject({
        audience: { eligible: 2, excludedByFrequency: 0 },
        cost: { estimate: { totalCents: 50 } },
      });
    } finally {
      await prisma.tenant.deleteMany({
        where: { id: { in: [tenant.id, other.id] } },
      });
    }
  });

  const redisUrl = process.env.MARKETING_SIMULATION_TEST_REDIS_URL;
  const queueTest = redisUrl ? it : it.skip;
  queueTest(
    'runs due revisions through Redis and recovers a transient worker interruption',
    async () => {
      if (!redisUrl) throw new Error('Missing isolated Redis URL');
      const probe = new Redis(redisUrl, {
        connectTimeout: 2000,
        commandTimeout: 3000,
        retryStrategy: () => null,
      });
      try {
        expect(await probe.ping()).toBe('PONG');
      } finally {
        probe.disconnect();
      }
      const tenant = await prisma.tenant.create({
        data: {
          slug: randomUUID(),
          name: 'Synthetic queue tenant',
          planTier: 'GROW',
          planTrial: false,
          marketingPaused: false,
        },
      });
      const config = new ConfigService({
        NODE_ENV: 'development',
        REDIS_URL: redisUrl,
        MARKETING_CAMPAIGN_SIMULATION_WORKER_ENABLED: 'true',
      });
      const infrastructure = new ConversionInfrastructure(config);
      const workers = [1, 2].map(
        () =>
          new MarketingCampaignSimulationWorker(
            infrastructure,
            prisma,
            campaigns,
          ),
      );
      const queue = new Queue('marketing-campaign-simulation', {
        connection: { ...infrastructure.connection, maxRetriesPerRequest: 1 },
      });
      const headers = { 'x-fixture-tenant': tenant.id };
      const execute = jest.spyOn(campaigns, 'executeSimulation');
      try {
        const sender = await prisma.channel.create({
          data: {
            tenantId: tenant.id,
            type: 'WHATSAPP',
            healthStatus: 'CONNECTED',
            marketingPaused: false,
            externalId: '99101',
            metadata: {
              accessToken: 'synthetic',
              phoneNumberId: '99101',
              wabaId: '99201',
            },
          },
        });
        const threadId = '51900000101';
        const conversation = await prisma.conversation.create({
          data: {
            tenantId: tenant.id,
            channelId: sender.id,
            externalThreadId: threadId,
            contactName: 'Cliente sintético',
          },
        });
        await recordWhatsAppConsent(prisma, {
          tenantId: tenant.id,
          threadId,
          conversationId: conversation.id,
          receivedAt: Date.now(),
          messageId: randomUUID(),
          text: 'Acepto recibir promociones por WhatsApp',
        });
        const audience = await prisma.marketingAudience.create({
          data: {
            tenantId: tenant.id,
            name: 'Sintética',
            rules: { all: [{ field: 'name', value: 'Cliente sintético' }] },
          },
        });
        await prisma.marketingTemplateCatalog.create({
          data: {
            tenantId: tenant.id,
            wabaId: '99201',
            syncedAt: new Date(),
            syncStartedAt: new Date(),
            templates: [
              {
                id: 'queue-template',
                name: 'queue_promo',
                language: 'es',
                status: 'APPROVED',
                category: 'MARKETING',
                components: [{ type: 'BODY', text: 'Campaña sintética' }],
              },
            ],
          },
        });
        const payload = {
          name: 'Programada',
          objective: 'PROMOTE_PRODUCTS',
          senderId: sender.id,
          audienceId: audience.id,
          templateId: 'queue-template',
          budgetCents: 25,
          schedule: { localDateTime: '2099-07-15T10:00', timeZone: 'UTC' },
        };
        const created = await app.inject({
          method: 'POST',
          url,
          headers,
          payload,
        });
        expect(created.statusCode).toBe(201);
        const { id } = created.json<{ id: string }>();
        const where = { tenantId: tenant.id, campaignId: id };
        const key = { tenantId_campaignId: where };

        for (const worker of workers) worker.onApplicationBootstrap();
        await Promise.all(workers.map((worker) => worker.reconcile()));
        expect(execute).not.toHaveBeenCalled();
        expect(
          await prisma.marketingCampaignSimulationJob.findUnique({
            where: key,
          }),
        ).toMatchObject({ revision: 1, status: 'PENDING' });
        const control = (
          action: string,
          revision: number,
          requestHeaders = headers,
        ) =>
          app.inject({
            method: 'POST',
            url: url + '/' + id + '/simulation-control',
            headers: requestHeaders,
            payload: { action, revision },
          });
        expect((await control('cancel', 0)).statusCode).toBe(400);
        expect((await control('retry', 1)).statusCode).toBe(409);
        expect((await control('resume', 1)).statusCode).toBe(409);
        expect((await control('invalid', 1)).statusCode).toBe(400);
        const paused = await control('pause', 1);
        expect(paused.statusCode).toBe(200);
        expect(paused.json<unknown>()).toMatchObject({
          status: 'PAUSED',
          revision: 2,
        });
        expect(
          await prisma.marketingCampaignSimulationJob.findUnique({
            where: key,
          }),
        ).toBeNull();
        expect((await control('retry', 1)).statusCode).toBe(409);
        expect((await control('resume', 1)).statusCode).toBe(409);
        expect((await control('retry', 2)).statusCode).toBe(409);
        expect((await control('pause', 2)).statusCode).toBe(409);
        const replaced = await app.inject({
          method: 'PUT',
          url: url + '/' + id,
          headers,
          payload: { ...payload, revision: 2 },
        });
        expect(replaced.statusCode).toBe(409);
        await Promise.all(workers.map((worker) => worker.onModuleDestroy()));
        workers.length = 0;
        const staleId = id + '-1';
        await queue.add(
          'simulate',
          { ...where, revision: 1 },
          { jobId: staleId, removeOnComplete: true },
        );
        const due = new Date('2000-01-01T10:00:00Z');
        await prisma.marketingCampaign.updateMany({
          where: { tenantId: tenant.id, id },
          data: { scheduledAt: due, scheduleLocalDateTime: '2000-01-01T10:00' },
        });
        const manual = await app.inject({
          method: 'POST',
          url: url + '/' + id + '/simulated-executions',
          headers,
          payload: { revision: 2 },
        });
        expect(manual.statusCode).toBe(409);
        const resumed = await control('resume', 2);
        expect(resumed.statusCode).toBe(200);
        expect(resumed.json<unknown>()).toMatchObject({
          status: 'DRAFT',
          revision: 3,
        });
        expect(
          await prisma.marketingCampaignSimulationJob.findUnique({
            where: key,
          }),
        ).toMatchObject({
          revision: 3,
          dueAt: due,
          status: 'PENDING',
        });
        execute.mockClear();
        execute.mockRejectedValueOnce(
          new Error('Synthetic worker interruption'),
        );
        // Both workers discover the pending revision on startup.
        for (let index = 0; index < 2; index++) {
          const worker = new MarketingCampaignSimulationWorker(
            infrastructure,
            prisma,
            campaigns,
          );
          workers.push(worker);
          worker.onApplicationBootstrap();
        }
        const until = Date.now() + 15_000;
        while (Date.now() < until) {
          const pending =
            await prisma.marketingCampaignSimulationJob.findUnique({
              where: key,
            });
          if (pending?.status === 'COMPLETED' && !(await queue.getJob(staleId)))
            break;
          await wait(100);
        }
        expect(await queue.getJob(staleId)).toBeUndefined();
        expect(execute.mock.calls).toEqual([
          [tenant.id, id, 3],
          [tenant.id, id, 3],
        ]);
        expect(
          await prisma.marketingCampaignSimulationJob.findUnique({
            where: key,
          }),
        ).toMatchObject({ revision: 3, status: 'COMPLETED' });
        const history = await prisma.marketingCampaignSimulation.findMany({
          where,
        });
        expect(history).toMatchObject([
          {
            revision: 3,
            status: 'COMPLETED',
            result: {
              mode: 'SIMULATED',
              simulatedRecipients: 1,
              dispatch: { decision: 'DENY' },
            },
          },
        ]);
        expect((await control('cancel', 3)).statusCode).toBe(409);
        expect((await control('retry', 3)).statusCode).toBe(409);
        const cleared = await app.inject({
          method: 'PUT',
          url: url + '/' + id,
          headers,
          payload: { ...payload, revision: 3, schedule: null },
        });
        expect(cleared.statusCode).toBe(200);
        expect(
          await prisma.marketingCampaignSimulationJob.findUnique({
            where: key,
          }),
        ).toBeNull();

        const failedDraft = await app.inject({
          method: 'PUT',
          url: url + '/' + id,
          headers,
          payload: { ...payload, revision: 4 },
        });
        expect(failedDraft.statusCode).toBe(200);
        execute.mockClear();
        for (let attempt = 0; attempt < 3; attempt++) {
          execute.mockRejectedValueOnce(
            new Error('Synthetic technical failure'),
          );
        }
        await prisma.$transaction([
          prisma.marketingCampaign.updateMany({
            where: { tenantId: tenant.id, id },
            data: {
              scheduledAt: due,
              scheduleLocalDateTime: '2000-01-01T10:00',
            },
          }),
          prisma.marketingCampaignSimulationJob.updateMany({
            where,
            data: { dueAt: due },
          }),
        ]);
        const waitForStatus = async (status: 'FAILED' | 'COMPLETED') => {
          const deadline = Date.now() + 20_000;
          while (Date.now() < deadline) {
            await workers[0].reconcile();
            const job =
              await prisma.marketingCampaignSimulationJob.findUniqueOrThrow({
                where: key,
              });
            if (job.status === status) return job;
            await wait(200);
          }
          throw new Error('Simulation job did not reach ' + status);
        };
        expect(await waitForStatus('FAILED')).toMatchObject({ revision: 5 });
        expect(execute).toHaveBeenCalledTimes(3);
        expect(
          await prisma.marketingCampaignSimulation.count({
            where: { ...where, revision: 5 },
          }),
        ).toBe(0);
        const detail = await app.inject({
          method: 'GET',
          url: url + '/' + id,
          headers,
        });
        expect(detail.json<unknown>()).toMatchObject({
          simulationJob: { status: 'FAILED', revision: 5 },
        });
        expect(
          (await control('retry', 5, { ...headers, 'x-fixture-role': 'AGENT' }))
            .statusCode,
        ).toBe(403);
        expect((await control('retry', 4)).statusCode).toBe(409);
        const retries = await Promise.all([
          control('retry', 5),
          control('retry', 5),
        ]);
        expect(retries.map((r) => r.statusCode).sort()).toEqual([200, 409]);
        expect(
          retries.find((r) => r.statusCode === 200)?.json<unknown>(),
        ).toMatchObject({
          revision: 6,
          simulationJob: { revision: 6, status: 'PENDING' },
        });
        expect(await waitForStatus('COMPLETED')).toMatchObject({
          revision: 6,
          dueAt: due,
        });
        expect(execute).toHaveBeenCalledTimes(4);
        expect(
          await prisma.marketingCampaignSimulation.findMany({
            where: { ...where, revision: 6 },
          }),
        ).toMatchObject([
          {
            status: 'COMPLETED',
            result: { simulatedRecipients: 1, dispatch: { decision: 'DENY' } },
          },
        ]);
        expect((await control('retry', 6)).statusCode).toBe(409);
        const series = await app.inject({
          method: 'PUT',
          url: url + '/' + id,
          headers,
          payload: {
            ...payload,
            revision: 6,
            schedule: {
              ...payload.schedule,
              recurrence: 'DAILY',
              remainingOccurrences: 3,
            },
          },
        });
        expect(series.statusCode).toBe(200);
        expect(series.json<unknown>()).toMatchObject({
          recurrence: 'DAILY',
          remainingOccurrences: 3,
        });
        const setDue = async (date: Date) => {
          await prisma.$transaction([
            prisma.marketingCampaign.updateMany({
              where: { tenantId: tenant.id, id },
              data: {
                scheduledAt: date,
                scheduleLocalDateTime: date.toISOString().slice(0, 16),
              },
            }),
            prisma.marketingCampaignSimulationJob.updateMany({
              where,
              data: { dueAt: date },
            }),
          ]);
        };
        const recent = new Date(
          Math.floor(Date.now() / 60_000) * 60_000 - 60_000,
        );
        await setDue(recent);
        const waitForRevision = async (revision: number) => {
          const deadline = Date.now() + 10_000;
          while (Date.now() < deadline) {
            await workers[0].reconcile();
            const job =
              await prisma.marketingCampaignSimulationJob.findUniqueOrThrow({
                where: key,
              });
            if (job.revision === revision) return job;
            await wait(100);
          }
          throw new Error('Missing next occurrence');
        };
        const next = await waitForRevision(8);
        expect(next).toMatchObject({
          status: 'PENDING',
          dueAt: new Date(recent.getTime() + 86_400_000),
        });
        expect((await control('pause', 8)).statusCode).toBe(200);
        expect((await control('resume', 9)).statusCode).toBe(200);
        await setDue(new Date(recent.getTime() - 3_600_000));
        expect(await waitForRevision(11)).toMatchObject({ status: 'PENDING' });
        await setDue(recent);
        expect(await waitForStatus('COMPLETED')).toMatchObject({
          revision: 11,
        });
        const seriesHistory = await prisma.marketingCampaignSimulation.findMany(
          {
            where: { ...where, revision: { gte: 7 } },
            orderBy: { revision: 'asc' },
          },
        );
        expect(seriesHistory).toMatchObject([
          {
            revision: 7,
            status: 'COMPLETED',
            result: { nextSchedule: { revision: 8, remainingOccurrences: 2 } },
          },
          {
            revision: 10,
            status: 'BLOCKED',
            result: {
              simulatedRecipients: 0,
              issues: [{ code: 'SCHEDULE_MISSED' }],
            },
          },
          {
            revision: 11,
            status: 'COMPLETED',
            result: { nextSchedule: null, dispatch: { decision: 'DENY' } },
          },
        ]);
        expect(
          await prisma.marketingCampaignSimulationRecipient.count({
            where: { ...where, revision: { gte: 7 } },
          }),
        ).toBe(2);

        const minute = (offset: number) =>
          new Date(recent.getTime() + offset * 60_000)
            .toISOString()
            .slice(11, 16);
        const hours = { start: minute(-5), end: minute(10) };
        const delayed = await app.inject({
          method: 'PUT',
          url: url + '/' + id,
          headers,
          payload: {
            ...payload,
            revision: 11,
            schedule: { ...payload.schedule, quietHours: hours },
          },
        });
        expect(delayed.statusCode).toBe(200);
        await setDue(new Date(recent.getTime() - 30 * 60_000));
        expect(await waitForStatus('COMPLETED')).toMatchObject({
          revision: 12,
        });
        expect(
          await prisma.marketingCampaignSimulation.findMany({
            where: { ...where, revision: 12 },
          }),
        ).toMatchObject([
          {
            status: 'BLOCKED',
            result: {
              simulatedRecipients: 0,
              issues: [{ code: 'SCHEDULE_QUIET_HOURS' }],
              dispatch: { decision: 'DENY' },
            },
          },
        ]);
        expect(
          await prisma.marketingCampaignSimulationRecipient.count({
            where: { ...where, revision: 12 },
          }),
        ).toBe(0);
      } finally {
        await Promise.all(workers.map((worker) => worker.onModuleDestroy()));
        await queue.close();
        await infrastructure.onModuleDestroy();
        execute.mockRestore();
        await prisma.tenant.deleteMany({ where: { id: tenant.id } });
      }
    },
    90_000,
  );

  it('persists drafts and atomically rejects stale revisions across concurrent edits', async () => {
    const tenants = await Promise.all(
      [randomUUID(), randomUUID()].map((slug) =>
        prisma.tenant.create({
          data: { slug, name: slug, planTier: 'GROW', planTrial: false },
        }),
      ),
    );
    const [owner, other] = tenants;
    const headers = { 'x-fixture-tenant': owner.id };
    const foreignHeaders = { 'x-fixture-tenant': other.id };
    try {
      const invalid = await app.inject({
        method: 'POST',
        url,
        headers,
        payload: { name: '   ' },
      });
      expect(invalid.statusCode).toBe(400);
      const forbidden = await app.inject({
        method: 'POST',
        url,
        headers: { ...headers, 'x-fixture-role': 'AGENT' },
        payload: { name: 'Campaña de prueba' },
      });
      expect(forbidden.statusCode).toBe(403);
      const status = await app.inject({
        method: 'POST',
        url,
        headers,
        payload: { name: 'Campaña de prueba', status: 'READY' },
      });
      expect(status.statusCode).toBe(400);

      const created = await app.inject({
        method: 'POST',
        url,
        headers,
        payload: { name: ' Campaña de prueba ' },
      });
      expect(created.statusCode).toBe(201);
      const draft = created.json<{ id: string }>();
      expect(draft).toMatchObject({
        name: 'Campaña de prueba',
        status: 'DRAFT',
        revision: 1,
      });
      const detail = url + '/' + draft.id;
      const isolatedList = await app.inject({
        method: 'GET',
        url,
        headers: foreignHeaders,
      });
      expect(isolatedList.statusCode).toBe(200);
      expect(isolatedList.json<unknown>()).toEqual([]);
      const isolatedRead = await app.inject({
        method: 'GET',
        url: detail,
        headers: foreignHeaders,
      });
      expect(isolatedRead.statusCode).toBe(404);
      const isolatedEdit = await app.inject({
        method: 'PUT',
        url: detail,
        headers: foreignHeaders,
        payload: { name: 'Ajena', revision: 1 },
      });
      expect(isolatedEdit.statusCode).toBe(404);

      const edits = await Promise.all(
        ['Primera', 'Segunda'].map((name) =>
          app.inject({
            method: 'PUT',
            url: detail,
            headers,
            payload: { name, objective: 'GENERATE_SALES', revision: 1 },
          }),
        ),
      );
      expect(edits.map((response) => response.statusCode).sort()).toEqual([
        200, 409,
      ]);
      const winner = edits
        .find((response) => response.statusCode === 200)
        ?.json<unknown>();
      const reloaded = await app.inject({
        method: 'GET',
        url: detail,
        headers,
      });
      expect(reloaded.statusCode).toBe(200);
      expect(reloaded.json<unknown>()).toEqual(winner);
      expect(winner).toMatchObject({
        objective: 'GENERATE_SALES',
        status: 'DRAFT',
        revision: 2,
      });
    } finally {
      await prisma.tenant.deleteMany({
        where: { id: { in: tenants.map(({ id }) => id) } },
      });
    }
  });
});
