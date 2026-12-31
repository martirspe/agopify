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
import {
  recordWhatsAppConsent,
  whatsappRecipientKey,
} from '../src/marketing/whatsapp-consent';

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

  it('reports verified outcomes and sample coverage for the immutable experiment revision', async () => {
    const [tenant, other] = await Promise.all(
      [randomUUID(), randomUUID()].map((slug) =>
        prisma.tenant.create({
          data: { slug, name: slug, planTier: 'GROW', planTrial: false },
        }),
      ),
    );
    try {
      const sender = await prisma.channel.create({
        data: { tenantId: tenant.id, type: 'WHATSAPP' },
      });
      const campaign = await prisma.marketingCampaign.create({
        data: { tenantId: tenant.id, name: 'Evidence fixture', revision: 4 },
      });
      const revision = 3;
      const scope = { tenantId: tenant.id, campaignId: campaign.id, revision };
      const earlierAt = new Date('2026-01-01T05:00:00Z');
      const scheduledAt = new Date('2026-01-02T05:00:00Z');
      const deliveredAt = new Date(scheduledAt.getTime() + 5_000);
      const replyAt = new Date(deliveredAt.getTime() + 5_000);
      const experiment = {
        senderId: sender.id,
        timeZone: 'America/Lima',
        controlPercent: 20,
        measurement: {
          durationDays: 7,
          primaryMetric: 'REPLIES',
          secondaryMetric: 'BUTTON_INTERACTIONS',
        },
      };
      await prisma.marketingCampaignSimulation.createMany({
        data: [
          {
            ...scope,
            revision: revision - 1,
            scheduledAt: earlierAt,
            executedAt: earlierAt,
            status: 'COMPLETED',
            result: { experiment, nextSchedule: { revision } },
          },
          {
            ...scope,
            scheduledAt,
            executedAt: scheduledAt,
            status: 'COMPLETED',
            result: { experiment },
          },
        ],
      });
      const subjects = Array.from({ length: 63 }, (_, index) => {
        const thread = String(51900000000 + index);
        const earlier = index < 60 && index % 30 < 15;
        const hours =
          index === 62 ? 184 : (earlier ? 0 : 24) + (index >= 30 ? 8 : 0);
        const sentAt = new Date(earlierAt.getTime() + hours * 3_600_000);
        return {
          conversationId: randomUUID(),
          messageId: randomUUID(),
          providerId: randomUUID(),
          thread,
          revision: earlier ? revision - 1 : revision,
          executedAt: earlier ? earlierAt : scheduledAt,
          sentAt,
          deliveredAt: new Date(sentAt.getTime() + 5_000),
          recipientKey: whatsappRecipientKey(tenant.id, thread)!,
          group:
            index === 60
              ? ('B' as const)
              : index === 61
                ? ('CONTROL' as const)
                : ('A' as const),
        };
      });
      await prisma.conversation.createMany({
        data: subjects.map((s) => ({
          id: s.conversationId,
          tenantId: tenant.id,
          channelId: sender.id,
          externalThreadId: '+' + s.thread,
        })),
      });
      // A repeat delivery belongs to the current report but only the first
      // eligible delivery contributes to the cross-revision timing sample.
      subjects.push({
        ...subjects[0],
        revision,
        executedAt: scheduledAt,
        sentAt: scheduledAt,
        deliveredAt,
        messageId: randomUUID(),
        providerId: randomUUID(),
      });
      await prisma.marketingCampaignSimulationRecipient.createMany({
        data: subjects.map((s) => ({
          ...scope,
          revision: s.revision,
          recipientKey: s.recipientKey,
          experimentGroup: s.group,
          purchaseSegment:
            s === subjects[62] ? 'first_purchase' : 'no_purchase',
          executedAt: s.executedAt,
        })),
      });
      await prisma.message.createMany({
        data: subjects.map((s) => ({
          id: s.messageId,
          conversationId: s.conversationId,
          direction: 'OUTBOUND',
          authorType: 'SYSTEM',
          externalId: s.providerId,
          body: 'Fixture',
          createdAt: s.sentAt,
        })),
      });
      await prisma.whatsAppDeliveryReceipt.createMany({
        data: subjects.map((s) => ({
          channelId: sender.id,
          externalId: s.providerId,
          rank: s.group === 'B' ? 0 : 2,
          firstDeliveredAt: s.group === 'B' ? null : s.deliveredAt,
        })),
      });
      const exposed = subjects[15];
      const reference = await prisma.marketingReference.create({
        data: {
          ...scope,
          issuedBy: 'fixture',
          tokenHash: randomUUID(),
          variant: 'A',
          channel: 'WHATSAPP',
          createdAt: scheduledAt,
          expiresAt: new Date(scheduledAt.getTime() + 7 * 86_400_000),
        },
      });
      const bind = () =>
        campaigns.bindExperimentMessage(
          tenant.id,
          campaign.id,
          revision,
          exposed.messageId,
          reference.id,
        );
      await expect(bind()).resolves.toEqual({ revision });
      await expect(bind()).resolves.toEqual({ revision });
      await expect(
        campaigns.bindExperimentMessage(
          tenant.id,
          campaign.id,
          revision,
          subjects[61].messageId,
        ),
      ).rejects.toThrow('El mensaje no corresponde a una asignación expuesta.');
      await prisma.marketingExperimentExposure.createMany({
        data: subjects
          .filter((s) => s !== exposed)
          .map((s) => ({
            ...scope,
            revision: s.revision,
            recipientKey: s.recipientKey,
            channelId: sender.id,
            messageId: s.messageId,
            providerMessageId: s.providerId,
          })),
      });
      await prisma.message.createMany({
        data: [
          ...subjects.slice(0, 5),
          ...subjects.slice(15, 20),
          subjects[30],
          subjects[45],
          subjects[46],
          subjects[62],
        ].map((subject) => {
          const delay = subject === subjects[46] ? 24 * 3_600_000 : 5_000;
          const at = new Date(subject.deliveredAt.getTime() + delay);
          return {
            conversationId: subject.conversationId,
            direction: 'INBOUND',
            authorType: 'BUYER',
            inboundKey: randomUUID(),
            body: 'Fixture',
            createdAt: at,
            metadata: {
              whatsappReply: {
                externalId: subject.providerId,
                receivedAt: at.getTime(),
              },
            },
          };
        }),
      });
      await prisma.whatsAppButtonInteraction.create({
        data: {
          channelId: sender.id,
          externalId: randomUUID(),
          parentId: exposed.providerId,
          occurredAt: replyAt,
        },
      });
      const order = await prisma.order.create({
        data: {
          tenantId: tenant.id,
          status: 'PAID',
          currency: 'PEN',
          totalCents: 2500,
          createdAt: replyAt,
        },
      });
      await prisma.marketingOrderAttribution.create({
        data: {
          tenantId: tenant.id,
          orderId: order.id,
          referenceId: reference.id,
        },
      });
      await prisma.paymentEvent.createMany({
        data: [
          { orderId: order.id, status: 'paid', createdAt: replyAt },
          {
            orderId: order.id,
            status: 'partially_refunded',
            refundedCents: 500,
          },
        ],
      });
      const reportUrl = `${url}/${campaign.id}/experiment-observations/${revision}`;
      const report = await app.inject({
        method: 'GET',
        url: reportUrl,
        headers: { 'x-fixture-tenant': tenant.id },
      });
      expect(report.statusCode).toBe(200);
      expect(report.json()).toMatchObject({
        revision,
        windowClosed: true,
        interpretation: 'DESCRIPTIVE_ONLY',
        segments: [
          {
            segment: 'no_purchase',
            assigned: 32,
            verifiedExposures: 31,
            sampleSize: 31,
            observed: {
              replies: 7,
              buttonInteractions: 1,
              conversions: 1,
              revenue: [{ currency: 'PEN', netCents: 2000 }],
            },
          },
          {
            segment: 'first_purchase',
            sampleSize: 1,
            observed: null,
          },
        ],
        timing: {
          timeZone: 'America/Lima',
          reviewedRevisions: 2,
          groups: [
            {
              group: 'A',
              status: 'RECOMMENDED',
              startHour: 0,
              endHour: 4,
              sampleSize: 30,
              days: 2,
              outcomes: 10,
              score: 10 / 30,
              comparisonScore: 2 / 30,
              comparedBands: 2,
            },
            { group: 'B', status: 'INSUFFICIENT_SAMPLE' },
          ],
        },
        groups: [
          {
            group: 'A',
            assigned: 32,
            verifiedExposures: 32,
            attributableExposures: 1,
            sampleStatus: 'DESCRIPTIVE_MINIMUM_MET',
            observed: {
              conversions: 1,
              replies: 8,
              buttonInteractions: 1,
              revenue: [{ currency: 'PEN', netCents: 2000 }],
            },
          },
          {
            group: 'B',
            assigned: 1,
            verifiedExposures: 0,
            sampleStatus: 'NO_VERIFIED_EXPOSURES',
            observed: null,
          },
          {
            group: 'CONTROL',
            assigned: 1,
            verifiedExposures: 0,
            sampleStatus: 'CONTROL_OUTCOMES_UNAVAILABLE',
            observed: null,
          },
        ],
      });
      await prisma.marketingCampaignSimulation.update({
        where: {
          tenantId_campaignId_revision: { ...scope, revision: revision - 1 },
        },
        data: { result: { experiment } },
      });
      const withoutContinuation = await app.inject({
        method: 'GET',
        url: reportUrl,
        headers: { 'x-fixture-tenant': tenant.id },
      });
      expect(withoutContinuation.statusCode).toBe(200);
      expect(withoutContinuation.json()).toMatchObject({
        timing: {
          reviewedRevisions: 1,
          groups: [
            { group: 'A', status: 'INSUFFICIENT_SAMPLE' },
            { group: 'B', status: 'INSUFFICIENT_SAMPLE' },
          ],
        },
      });
      expect(
        (
          await app.inject({
            method: 'GET',
            url: reportUrl,
            headers: {
              'x-fixture-tenant': other.id,
            },
          })
        ).statusCode,
      ).toBe(404);
      expect(
        (
          await app.inject({
            method: 'GET',
            url: reportUrl,
            headers: {
              'x-fixture-tenant': tenant.id,
              'x-fixture-role': 'AGENT',
            },
          })
        ).statusCode,
      ).toBe(403);
    } finally {
      await prisma.tenant.deleteMany({
        where: { id: { in: [tenant.id, other.id] } },
      });
    }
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
    const headers: Record<string, string> = { 'x-fixture-tenant': tenant.id };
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
      const experiment = {
        templateId: alternative.id,
        controlPercent: 20,
        durationDays: 14,
        primaryMetric: 'NET_REVENUE',
        secondaryMetric: 'CONVERSIONS',
      };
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
      expect(
        (await saveExperiment({ ...experiment, durationDays: 0 })).statusCode,
      ).toBe(400);
      expect(
        (
          await saveExperiment({
            ...experiment,
            secondaryMetric: experiment.primaryMetric,
          })
        ).statusCode,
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
          objective: 'PROMOTE_PRODUCTS',
          measurement: {
            durationDays: 14,
            startsAt: null,
            endsAt: null,
            primaryMetric: 'NET_REVENUE',
            secondaryMetric: 'CONVERSIONS',
            observed: null,
            evidenceStatus: 'NO_VERIFIED_EXPOSURES',
          },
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
      await prisma.marketingCampaign.update({
        where: { id: savedExperiment.id },
        data: {
          scheduledAt: new Date('2000-01-01T10:00:00.000Z'),
          scheduleLocalDateTime: '2000-01-01T10:00',
          scheduleTimeZone: 'UTC',
        },
      });
      const historyUrl = `${experimentUrl}/simulated-executions`;
      const execution = await app.inject({
        method: 'POST',
        url: historyUrl,
        headers,
        payload: { revision: savedExperiment.revision },
      });
      const snapshot = {
        revision: 1,
        status: 'COMPLETED',
        result: {
          experiment: {
            objective: 'PROMOTE_PRODUCTS',
            templateIdB: alternative.id,
            sampleSize: 1,
            measurement: {
              durationDays: 14,
              startsAt: '2000-01-01T10:00:00.000Z',
              endsAt: '2000-01-15T10:00:00.000Z',
              primaryMetric: 'NET_REVENUE',
              secondaryMetric: 'CONVERSIONS',
              observed: null,
              evidenceStatus: 'NO_VERIFIED_EXPOSURES',
            },
          },
          dispatch: { decision: 'DENY' },
        },
      };
      expect(execution.json()).toMatchObject(snapshot);
      const [assignment] =
        await prisma.marketingCampaignSimulationRecipient.findMany({
          where: {
            tenantId: tenant.id,
            campaignId: savedExperiment.id,
            revision: savedExperiment.revision,
          },
          select: {
            experimentGroup: true,
            exposure: true,
            purchaseSegment: true,
          },
        });
      expect(assignment.experimentGroup).toMatch(/^(A|B|CONTROL)$/);
      expect(assignment.purchaseSegment).toBe('no_purchase');
      expect(assignment.exposure).toBeNull();
      const preserved = await updateExperiment(savedExperiment.revision, {
        name: 'Renombrada',
        schedule: null,
      });
      expect(preserved.json()).toMatchObject({
        revision: 2,
        experimentTemplateId: alternative.id,
        experimentControlPercent: 20,
        experimentDurationDays: 14,
        experimentPrimaryMetric: 'NET_REVENUE',
        experimentSecondaryMetric: 'CONVERSIONS',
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
        experimentDurationDays: null,
      });
      const experimentHistory = await app.inject({
        method: 'GET',
        url: historyUrl,
        headers,
      });
      expect(experimentHistory.json()).toMatchObject([snapshot]);
      expect(
        (
          await app.inject({
            method: 'GET',
            url: historyUrl,
            headers: { 'x-fixture-tenant': other.id },
          })
        ).statusCode,
      ).toBe(404);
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
        { schedule: { ...schedule, dailyLimit: 0 } },
        { schedule: { ...schedule, batchSize: 2 } },
        { schedule: { ...schedule, batchIntervalMinutes: 5 } },
        { schedule: { ...schedule, batchSize: 1001, batchIntervalMinutes: 1 } },
        { schedule: { ...schedule, batchSize: 1, batchIntervalMinutes: 1441 } },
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
      const metrics = (requestHeaders = headers) =>
        app.inject({
          method: 'GET',
          url: detail + '/simulation-metrics',
          headers: requestHeaders,
        });
      expect((await metrics({ 'x-fixture-tenant': other.id })).statusCode).toBe(
        404,
      );
      expect(
        (await metrics({ ...headers, 'x-fixture-role': 'AGENT' })).statusCode,
      ).toBe(403);
      expect((await metrics()).json<unknown>()).toMatchObject({
        mode: 'SIMULATED',
        completed: 1,
        blocked: 1,
        processed: 1,
        uniqueRecipients: 1,
        costs: [{ currency: 'PEN', totalCents: 25 }],
        unpriced: 0,
        latestAudience: { revision: 4, selected: 2, eligible: 1, excluded: 1 },
        eligibilityRate: 0.5,
      });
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

      // Repeat one recipient across batches whose estimates cover the full audience.
      const historyScope = { tenantId: tenant.id, campaignId: campaign.id };
      const { recipientKey } =
        await prisma.marketingCampaignSimulationRecipient.findFirstOrThrow({
          where: historyScope,
        });
      const revisions = Array.from({ length: 25 }, (_, i) => i + 6);
      await prisma.marketingCampaignSimulation.createMany({
        data: revisions.map((revision) => ({
          ...historyScope,
          revision,
          scheduledAt: new Date(dueAt),
          status: 'COMPLETED',
          result: {
            simulatedRecipients: 1,
            cost: {
              source: 'SYNTHETIC',
              currency: 'PEN',
              estimate: { unitCents: 25, totalCents: 100 },
            },
          },
        })),
      });
      await prisma.marketingCampaignSimulationRecipient.createMany({
        data: revisions.map((revision) => ({
          ...historyScope,
          revision,
          recipientKey,
          executedAt: new Date(dueAt),
        })),
      });
      expect((await metrics()).json<unknown>()).toMatchObject({
        completed: 26,
        blocked: 1,
        processed: 26,
        uniqueRecipients: 1,
        costs: [{ currency: 'PEN', totalCents: 650 }],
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
      const headers: Record<string, string> = { 'x-fixture-tenant': tenant.id };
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
        const addContact = async (externalThreadId: string) => {
          const contact = await prisma.conversation.create({
            data: {
              tenantId: tenant.id,
              channelId: sender.id,
              externalThreadId,
              contactName: 'Cliente sintético',
            },
          });
          await recordWhatsAppConsent(prisma, {
            tenantId: tenant.id,
            threadId: externalThreadId,
            conversationId: contact.id,
            receivedAt: Date.now(),
            messageId: randomUUID(),
            text: 'Acepto recibir promociones por WhatsApp',
          });
        };
        for (const number of ['51900000102', '51900000103', '51900000104']) {
          await addContact(number);
        }
        await prisma.marketingCampaignSimulationRecipient.updateMany({
          where,
          data: { executedAt: due },
        });
        const plan = {
          ...payload,
          revision: 12,
          budgetCents: 100,
          schedule: {
            ...payload.schedule,
            dailyLimit: 3,
            batchSize: 2,
            batchIntervalMinutes: 5,
          },
        };
        const saved = await app.inject({
          method: 'PUT',
          url: url + '/' + id,
          headers,
          payload: plan,
        });
        expect(saved.statusCode).toBe(200);
        const runBatch = (revision: number, action = 'simulated-executions') =>
          app.inject({
            method: 'POST',
            url: url + '/' + id + '/' + action,
            headers,
            payload: { revision },
          });
        expect((await runBatch(13, 'simulate')).json<unknown>()).toMatchObject({
          valid: true,
          batch: { size: 2, pending: 2, used: 0 },
          cost: { estimate: { totalCents: 100 } },
        });
        await setDue(new Date(Math.floor(Date.now() / 60000) * 60000));
        await Promise.all([
          runBatch(13),
          ...workers.map((worker) => worker.reconcile()),
        ]);
        const firstBatch = await waitForRevision(14);
        expect(firstBatch.dueAt.getTime()).toBeGreaterThan(Date.now());
        expect(
          await prisma.marketingCampaignPendingRecipient.count({ where }),
        ).toBe(2);
        expect((await runBatch(14)).statusCode).toBe(409);
        expect((await control('pause', 14)).statusCode).toBe(200);
        expect((await control('resume', 15)).statusCode).toBe(200);
        await addContact('51900000105');
        await setDue(new Date(Math.floor(Date.now() / 60000) * 60000));
        const secondBatch = await waitForRevision(17);
        const today = new Date().toISOString().slice(0, 10);
        expect(secondBatch.dueAt.toISOString().slice(0, 10)).not.toBe(today);
        expect(
          await prisma.marketingCampaignPendingRecipient.count({ where }),
        ).toBe(1);
        await Promise.all(workers.map((worker) => worker.onModuleDestroy()));
        workers.length = 0;
        // Lose the Redis queue while the next batch exists only in PostgreSQL.
        await queue.obliterate();
        // Simulate a local day rollover without waiting for the next midnight.
        await prisma.marketingCampaignSimulationRecipient.updateMany({
          where: { ...where, revision: { gte: 13 } },
          data: { executedAt: due },
        });
        await setDue(new Date(Math.floor(Date.now() / 60000) * 60000));
        const restarted = new MarketingCampaignSimulationWorker(
          infrastructure,
          prisma,
          campaigns,
        );
        workers.push(restarted);
        restarted.onApplicationBootstrap();
        expect(await waitForStatus('COMPLETED')).toMatchObject({
          revision: 17,
        });
        const batchHistory = await prisma.marketingCampaignSimulation.findMany({
          where: { ...where, revision: { gte: 13 } },
          orderBy: { revision: 'asc' },
        });
        expect(batchHistory).toMatchObject([
          {
            revision: 13,
            result: { simulatedRecipients: 2, batch: { pending: 2 } },
          },
          {
            revision: 16,
            result: { simulatedRecipients: 1, batch: { used: 2, pending: 1 } },
          },
          {
            revision: 17,
            result: {
              simulatedRecipients: 1,
              batch: { used: 0, pending: 0 },
              dispatch: { decision: 'DENY' },
            },
          },
        ]);
        const recipients =
          await prisma.marketingCampaignSimulationRecipient.findMany({
            where: { ...where, revision: { gte: 13 } },
          });
        expect(recipients).toHaveLength(4);
        expect(new Set(recipients.map((row) => row.recipientKey)).size).toBe(4);

        // Restore a stale pending flag while retaining the committed batch history.
        await prisma.marketingCampaignSimulationJob.update({
          where: key,
          data: { status: 'PENDING' },
        });
        const calls = execute.mock.calls.length;
        expect(await waitForStatus('COMPLETED')).toMatchObject({
          revision: 17,
        });
        expect(execute).toHaveBeenCalledTimes(calls);
        expect(await queue.getJob(id + '-17')).toBeUndefined();
        expect(
          await prisma.marketingCampaignSimulationRecipient.count({
            where: { ...where, revision: { gte: 13 } },
          }),
        ).toBe(4);
        expect(
          await prisma.marketingCampaignPendingRecipient.count({ where }),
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
