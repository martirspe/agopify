import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  MarketingCampaign,
  MarketingCampaignObjective,
  MarketingExperimentMetric,
  Prisma,
} from '@prisma/client';
import { PlanLimitsService } from '../billing/plan-limits.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  batches,
  MarketingAudienceService,
} from './marketing-audience.service';
import { MarketingControlsService } from './marketing-controls.service';
import { MarketingTemplateCatalogService } from './marketing-template-catalog.service';

import {
  campaignContentRequirements,
  validateCampaignContent,
  validCampaignMediaUrl,
  type CampaignMediaFormat,
  type CampaignVariableValue,
} from './marketing-campaign-content';

import {
  campaignScheduleMessages,
  resolveCampaignSchedule,
  nextOccurrence,
  nextBatch,
  localDay,
  scheduleHoursIssue,
  type CampaignScheduleInput,
} from './marketing-campaign-schedule';

import { simulateCampaignCost } from './marketing-campaign-cost';
import {
  campaignExperimentGroup,
  campaignExperimentSnapshot,
  previewCampaignExperiment,
} from './marketing-campaign-experiment';
import {
  campaignExperimentObservations,
  type ExperimentObservationWindow,
} from './marketing-campaign-observations';
import { whatsappRecipientKey } from './whatsapp-consent';

const simulationJob = { select: { status: true, revision: true } } as const;

type StoredExperimentRun = {
  experiment?: NonNullable<ReturnType<typeof campaignExperimentSnapshot>> & {
    senderId?: string | null;
    timeZone?: string | null;
  };
  nextSchedule?: { revision: number } | null;
};

interface CampaignDraft {
  name: string;
  description?: string | null;
  objective?: MarketingCampaignObjective | null;
  senderId?: string | null;
  audienceId?: string | null;
  templateId?: string | null;
  experiment?: {
    templateId: string;
    controlPercent: number;
    durationDays?: number;
    primaryMetric?: MarketingExperimentMetric;
    secondaryMetric?: MarketingExperimentMetric | null;
  } | null;
  templateVariables?: CampaignVariableValue[];
  headerMediaFormat?: CampaignMediaFormat | null;
  headerMediaUrl?: string | null;
  schedule?: CampaignScheduleInput | null;
  budgetCents?: number | null;
  frequencyLimit?: number | null;
}

function findTemplate(templates: Prisma.JsonValue, id: string) {
  return Array.isArray(templates)
    ? templates.find(
        (item): item is Prisma.JsonObject =>
          !!item &&
          typeof item === 'object' &&
          !Array.isArray(item) &&
          item.id === id,
      )
    : undefined;
}

@Injectable()
export class MarketingCampaignService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly limits: PlanLimitsService,
    private readonly audiences: MarketingAudienceService,
    private readonly catalog: MarketingTemplateCatalogService,
    private readonly controls: MarketingControlsService,
  ) {}

  private async assertAccess(tenantId: string) {
    if (!(await this.limits.canAccessMarketing(tenantId))) {
      throw new ForbiddenException(
        'Marketing requiere un plan activo desde Crece.',
      );
    }
  }

  async list(tenantId: string, page: number) {
    await this.assertAccess(tenantId);
    return this.prisma.marketingCampaign.findMany({
      where: { tenantId },
      include: { simulationJob },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      skip: (page - 1) * 25,
      take: 25,
    });
  }

  async read(tenantId: string, id: string) {
    await this.assertAccess(tenantId);
    return this.readDraft(tenantId, id);
  }

  private async readDraft(
    tenantId: string,
    id: string,
    db: Prisma.TransactionClient = this.prisma,
  ) {
    const campaign = await db.marketingCampaign.findFirst({
      where: { tenantId, id },
      include: { simulationJob },
    });
    if (!campaign) throw new NotFoundException('Campaña no encontrada.');
    return campaign;
  }

  async contentRequirements(
    tenantId: string,
    senderId: string,
    templateId: string,
  ) {
    await this.assertAccess(tenantId);
    const catalog = await this.catalog.inspect(tenantId, senderId);
    const template = findTemplate(catalog.templates, templateId);
    if (!template)
      throw new NotFoundException(
        'Plantilla no encontrada en el catálogo del emisor.',
      );
    const requirements = campaignContentRequirements(template);
    return {
      variables: requirements.variables.map(({ key, label, urlPrefix }) => ({
        key,
        label,
        kind: urlPrefix ? 'URL_SUFFIX' : 'TEXT',
      })),
      mediaFormat: requirements.mediaFormat,
      supported: requirements.contentAvailable && !requirements.unsupported,
    };
  }

  async save(
    tenantId: string,
    draft: CampaignDraft,
    current?: { id: string; revision: number },
  ) {
    await this.assertAccess(tenantId);
    const previous = current
      ? await this.readDraft(tenantId, current.id)
      : null;
    if (current && previous?.revision !== current.revision) {
      throw new ConflictException('El borrador de campaña cambió.');
    }
    if (previous?.batchAnchor) {
      throw new ConflictException(
        'Cancela la programación antes de editar una campaña con lotes pendientes.',
      );
    }
    const name = draft.name.trim();
    if (!name) throw new BadRequestException('Indica el nombre de la campaña.');
    const senderId =
      draft.senderId === undefined
        ? (previous?.senderId ?? null)
        : draft.senderId;
    const audienceId =
      draft.audienceId === undefined
        ? (previous?.audienceId ?? null)
        : draft.audienceId;
    const senderChanged = senderId !== (previous?.senderId ?? null);
    const templateId =
      draft.templateId === undefined
        ? senderChanged
          ? null
          : (previous?.templateId ?? null)
        : draft.templateId;
    let templateWabaId = templateId ? (previous?.templateWabaId ?? null) : null;
    let localCatalog:
      | Awaited<ReturnType<MarketingTemplateCatalogService['inspect']>>
      | undefined;
    if (
      draft.senderId &&
      senderChanged &&
      !(await this.prisma.channel.count({
        where: { tenantId, id: draft.senderId, type: 'WHATSAPP' },
      }))
    )
      throw new NotFoundException('Emisor de WhatsApp no encontrado.');
    if (
      draft.audienceId &&
      draft.audienceId !== previous?.audienceId &&
      !(await this.prisma.marketingAudience.count({
        where: { tenantId, id: draft.audienceId },
      }))
    )
      throw new NotFoundException('Audiencia no encontrada.');
    if (templateId && (senderChanged || templateId !== previous?.templateId)) {
      if (!senderId)
        throw new BadRequestException(
          'Selecciona un emisor para la plantilla.',
        );
      localCatalog = await this.catalog.inspect(tenantId, senderId);
      if (!findTemplate(localCatalog.templates, templateId)) {
        throw new NotFoundException(
          'Plantilla no encontrada en el catálogo del emisor.',
        );
      }
      templateWabaId = localCatalog.wabaId;
    }
    const experimentTemplateId =
      draft.experiment === undefined
        ? (previous?.experimentTemplateId ?? null)
        : (draft.experiment?.templateId ?? null);
    const experimentControlPercent =
      draft.experiment === undefined
        ? (previous?.experimentControlPercent ?? null)
        : (draft.experiment?.controlPercent ?? null);
    const experimentDurationDays = experimentTemplateId
      ? (draft.experiment?.durationDays ??
        previous?.experimentDurationDays ??
        7)
      : null;
    const experimentPrimaryMetric = experimentTemplateId
      ? (draft.experiment?.primaryMetric ??
        previous?.experimentPrimaryMetric ??
        'CONVERSIONS')
      : null;
    const experimentSecondaryMetric = experimentTemplateId
      ? draft.experiment?.secondaryMetric === undefined
        ? (previous?.experimentSecondaryMetric ?? null)
        : draft.experiment.secondaryMetric
      : null;
    if (
      experimentSecondaryMetric &&
      experimentSecondaryMetric === experimentPrimaryMetric
    ) {
      throw new BadRequestException(
        'Selecciona métricas principal y secundaria distintas.',
      );
    }
    if (experimentTemplateId !== null) {
      if (!templateId || !senderId || experimentTemplateId === templateId) {
        throw new BadRequestException(
          'Selecciona dos plantillas distintas del mismo emisor para el experimento.',
        );
      }
      localCatalog ??= await this.catalog.inspect(tenantId, senderId);
      const primary = findTemplate(localCatalog.templates, templateId);
      const alternative = findTemplate(
        localCatalog.templates,
        experimentTemplateId,
      );
      if (
        templateWabaId !== localCatalog.wabaId ||
        primary?.category !== 'MARKETING' ||
        primary.status !== 'APPROVED' ||
        alternative?.category !== 'MARKETING' ||
        alternative.status !== 'APPROVED'
      ) {
        throw new BadRequestException(
          'Selecciona dos plantillas de Marketing aprobadas del emisor.',
        );
      }
    }
    const selectionChanged =
      senderChanged || templateId !== (previous?.templateId ?? null);
    const templateVariables =
      draft.templateVariables ??
      (selectionChanged ? [] : (previous?.templateVariables ?? []));
    const headerMediaFormat =
      draft.headerMediaFormat === undefined
        ? selectionChanged
          ? null
          : (previous?.headerMediaFormat ?? null)
        : draft.headerMediaFormat;
    const headerMediaUrl =
      draft.headerMediaUrl === undefined
        ? selectionChanged
          ? null
          : (previous?.headerMediaUrl ?? null)
        : draft.headerMediaUrl?.trim() || null;

    if (
      draft.templateVariables &&
      new Set(draft.templateVariables.map(({ key }) => key)).size !==
        draft.templateVariables.length
    ) {
      throw new BadRequestException(
        'Cada variable debe configurarse una sola vez.',
      );
    }
    if (headerMediaUrl && !validCampaignMediaUrl(headerMediaUrl)) {
      throw new BadRequestException(
        'Indica una URL HTTPS válida para el encabezado.',
      );
    }
    if (
      !templateId &&
      (headerMediaFormat ||
        headerMediaUrl ||
        (Array.isArray(templateVariables) && templateVariables.length))
    ) {
      throw new BadRequestException(
        'Selecciona una plantilla para configurar su contenido.',
      );
    }
    const schedule = draft.schedule;
    let scheduling: Partial<
      Pick<
        MarketingCampaign,
        | 'scheduledAt'
        | 'scheduleLocalDateTime'
        | 'scheduleTimeZone'
        | 'windowStart'
        | 'windowEnd'
        | 'quietStart'
        | 'quietEnd'
        | 'dailyLimit'
        | 'batchSize'
        | 'batchIntervalMinutes'
        | 'recurrence'
        | 'remainingOccurrences'
      >
    > = {};
    if (schedule === null) {
      scheduling = {
        scheduledAt: null,
        scheduleLocalDateTime: null,
        scheduleTimeZone: null,
        windowStart: null,
        windowEnd: null,
        quietStart: null,
        quietEnd: null,
        dailyLimit: null,
        batchSize: null,
        batchIntervalMinutes: null,
        recurrence: null,
        remainingOccurrences: null,
      };
    } else if (schedule) {
      if (
        [schedule.window, schedule.quietHours].some(
          (range) => range && range.start === range.end,
        )
      ) {
        throw new BadRequestException({
          code: 'SCHEDULE_RANGE_INVALID',
          message: 'El inicio y el fin de cada franja deben ser distintos.',
        });
      }
      if (
        (schedule.batchSize == null) !==
        (schedule.batchIntervalMinutes == null)
      ) {
        throw new BadRequestException(
          'Indica el tamaño del lote y el intervalo entre lotes.',
        );
      }
      const recurrence = schedule.recurrence ?? null;
      const remainingOccurrences = schedule.remainingOccurrences ?? null;
      if (
        !!recurrence !== (remainingOccurrences !== null) ||
        (remainingOccurrences === 1 &&
          (previous?.remainingOccurrences !== 1 ||
            previous.recurrence !== recurrence))
      ) {
        throw new BadRequestException(
          'Indica una frecuencia y entre 2 y 365 ejecuciones para la serie.',
        );
      }
      const resolved = resolveCampaignSchedule(schedule);
      if (resolved.issue) {
        throw new BadRequestException({
          code: resolved.issue,
          message: campaignScheduleMessages[resolved.issue],
        });
      }
      const changed =
        schedule.localDateTime !== previous?.scheduleLocalDateTime ||
        schedule.timeZone !== previous?.scheduleTimeZone ||
        resolved.scheduledAt.getTime() !== previous?.scheduledAt?.getTime();
      if (changed && resolved.scheduledAt.getTime() <= Date.now()) {
        throw new BadRequestException({
          code: 'SCHEDULE_PAST',
          message: campaignScheduleMessages.SCHEDULE_PAST,
        });
      }
      scheduling = {
        scheduledAt: resolved.scheduledAt,
        scheduleLocalDateTime: schedule.localDateTime,
        scheduleTimeZone: schedule.timeZone,
        windowStart: schedule.window?.start ?? null,
        windowEnd: schedule.window?.end ?? null,
        quietStart: schedule.quietHours?.start ?? null,
        quietEnd: schedule.quietHours?.end ?? null,
        dailyLimit: schedule.dailyLimit ?? null,
        batchSize: schedule.batchSize ?? null,
        batchIntervalMinutes: schedule.batchIntervalMinutes ?? null,
        recurrence,
        remainingOccurrences,
      };
    }
    const data = {
      ...scheduling,
      ...(draft.frequencyLimit !== undefined && {
        frequencyLimit: draft.frequencyLimit,
      }),
      ...(draft.budgetCents !== undefined && {
        budgetCents: draft.budgetCents,
      }),
      name,
      description: draft.description?.trim() || null,
      objective: draft.objective ?? null,
      senderId,
      audienceId,
      templateId,
      templateWabaId,
      experimentTemplateId,
      experimentControlPercent,
      experimentDurationDays,
      experimentPrimaryMetric,
      experimentSecondaryMetric,
      templateVariables: templateVariables as Prisma.InputJsonValue,
      headerMediaFormat,
      headerMediaUrl,
    };
    return this.prisma.$transaction(async (tx) => {
      const campaign = current
        ? await this.updateDraft(tx, tenantId, current, data)
        : await tx.marketingCampaign.create({ data: { tenantId, ...data } });
      const scope = { tenantId, campaignId: campaign.id };
      if (campaign.scheduledAt && campaign.scheduledAt.getTime() > Date.now()) {
        const job = {
          revision: campaign.revision,
          dueAt: campaign.scheduledAt,
          status: 'PENDING' as const,
        };
        await tx.marketingCampaignSimulationJob.upsert({
          where: { tenantId_campaignId: scope },
          create: { ...scope, ...job },
          update: job,
        });
      } else {
        await tx.marketingCampaignSimulationJob.deleteMany({ where: scope });
      }
      return this.readDraft(tenantId, campaign.id, tx);
    });
  }

  private async updateDraft(
    tx: Prisma.TransactionClient,
    tenantId: string,
    current: { id: string; revision: number },
    data: Prisma.MarketingCampaignUpdateManyMutationInput,
  ) {
    const update = await tx.marketingCampaign.updateMany({
      where: {
        tenantId,
        id: current.id,
        revision: current.revision,
        status: 'DRAFT',
      },
      data: { ...data, revision: { increment: 1 } },
    });
    if (!update.count)
      throw new ConflictException('El borrador de campaña cambió.');
    return tx.marketingCampaign.findFirstOrThrow({
      where: { tenantId, id: current.id },
    });
  }

  private async lockRevision(
    tx: Prisma.TransactionClient,
    tenantId: string,
    id: string,
    revision: number,
  ) {
    const [current] = await tx.$queryRaw<
      Pick<MarketingCampaign, 'revision' | 'status' | 'scheduledAt'>[]
    >`
      SELECT "revision", "status"::text, "scheduledAt" FROM "MarketingCampaign"
      WHERE "tenantId" = ${tenantId} AND "id" = ${id}
      FOR UPDATE
    `;
    if (!current) throw new NotFoundException('Campaña no encontrada.');
    if (current.revision !== revision)
      throw new ConflictException('El borrador de campaña cambió.');
    return current;
  }

  async controlSimulation(
    tenantId: string,
    id: string,
    revision: number,
    action: 'pause' | 'resume' | 'cancel' | 'retry',
  ) {
    await this.assertAccess(tenantId);
    return this.prisma.$transaction(async (tx) => {
      const current = await this.lockRevision(tx, tenantId, id, revision);
      const { scheduledAt, status } = current;
      if (
        !scheduledAt ||
        status === 'CANCELLED' ||
        ((action === 'pause' || action === 'retry') && status !== 'DRAFT') ||
        (action === 'resume' && status !== 'PAUSED')
      ) {
        throw new ConflictException('La programación no admite esta acción.');
      }
      const scope = { tenantId, campaignId: id };
      const executed = await tx.marketingCampaignSimulation.findUnique({
        where: { tenantId_campaignId_revision: { ...scope, revision } },
        select: { revision: true },
      });
      if (executed)
        throw new ConflictException(
          'La revisión ya tiene una ejecución simulada.',
        );
      const next = await tx.marketingCampaign.update({
        where: { tenantId_id: { tenantId, id } },
        data: {
          ...(action === 'cancel' && { batchAnchor: null, batchProcessed: 0 }),
          status:
            action === 'pause'
              ? 'PAUSED'
              : action === 'cancel'
                ? 'CANCELLED'
                : 'DRAFT',
          revision: { increment: 1 },
        },
      });
      if (action === 'cancel') {
        await tx.marketingCampaignPendingRecipient.deleteMany({ where: scope });
      }
      if (action === 'retry') {
        const recovered = await tx.marketingCampaignSimulationJob.updateMany({
          where: {
            ...scope,
            revision,
            status: 'FAILED',
            dueAt: { lte: new Date() },
          },
          data: { revision: next.revision, status: 'PENDING' },
        });
        if (!recovered.count) {
          throw new ConflictException(
            'Solo puedes reintentar una simulación con un fallo técnico.',
          );
        }
      } else if (action === 'resume') {
        await tx.marketingCampaignSimulationJob.create({
          data: { ...scope, revision: next.revision, dueAt: scheduledAt },
        });
      } else {
        await tx.marketingCampaignSimulationJob.deleteMany({ where: scope });
      }
      return this.readDraft(tenantId, id, tx);
    });
  }

  async simulationMetrics(tenantId: string, id: string) {
    await this.read(tenantId, id);
    const [metrics] = await this.prisma.$queryRaw<
      {
        completed: number;
        blocked: number;
        processed: number;
        uniqueRecipients: number;
        costs: { currency: string; totalCents: number }[];
        unpriced: number;
        latestAudience: {
          revision: number;
          selected: number;
          eligible: number;
          excluded: number;
        } | null;
      }[]
    >`
      WITH executions AS (
        SELECT revision, status, result->'audience' AS audience,
          CASE WHEN result #>> '{cost,source}' = 'SYNTHETIC'
            THEN result #>> '{cost,currency}' END AS currency,
          (result #>> '{cost,estimate,unitCents}')::numeric AS unit
        FROM "MarketingCampaignSimulation"
        WHERE "tenantId" = ${tenantId} AND "campaignId" = ${id}
      ), recipients AS (
        SELECT revision, "recipientKey"
        FROM "MarketingCampaignSimulationRecipient"
        WHERE "tenantId" = ${tenantId} AND "campaignId" = ${id}
      ), costs AS (
        SELECT currency, sum(unit) AS total, count(*) AS processed
        FROM recipients JOIN executions USING (revision)
        WHERE status = 'COMPLETED'
        GROUP BY currency, unit IS NULL
      )
      SELECT
        (SELECT count(*) FROM executions WHERE status = 'COMPLETED')::int AS completed,
        (SELECT count(*) FROM executions WHERE status = 'BLOCKED')::int AS blocked,
        count(*)::int AS processed,
        count(DISTINCT "recipientKey")::int AS "uniqueRecipients",
        COALESCE((SELECT jsonb_agg(jsonb_build_object('currency', currency, 'totalCents', total)
          ORDER BY currency) FROM costs WHERE currency IS NOT NULL AND total IS NOT NULL), '[]') AS costs,
        COALESCE((SELECT sum(processed) FROM costs WHERE currency IS NULL OR total IS NULL), 0)::int AS unpriced,
        (SELECT jsonb_build_object('revision', revision, 'selected', audience->'selected',
          'eligible', audience->'eligible', 'excluded', audience->'excluded')
          FROM executions WHERE jsonb_typeof(audience) = 'object'
          ORDER BY revision DESC LIMIT 1) AS "latestAudience"
      FROM recipients
    `;
    const audience = metrics.latestAudience;
    return {
      mode: 'SIMULATED',
      ...metrics,
      eligibilityRate: audience?.selected
        ? audience.eligible / audience.selected
        : null,
    };
  }

  async simulatedExecutions(tenantId: string, id: string) {
    await this.read(tenantId, id);
    return this.prisma.marketingCampaignSimulation.findMany({
      where: { tenantId, campaignId: id },
      orderBy: { revision: 'desc' },
      take: 25,
    });
  }

  async experimentObservations(tenantId: string, id: string, revision: number) {
    await this.read(tenantId, id);
    const { scope, experiment, startsAt, endsAt } =
      await this.experimentRevision(tenantId, id, revision);
    const { primaryMetric, secondaryMetric } = experiment.measurement;
    const now = new Date();
    const previousWindows =
      now >= endsAt && experiment.senderId
        ? await this.previousTimingWindows(scope, experiment)
        : [];
    return {
      revision,
      startsAt,
      endsAt,
      primaryMetric,
      secondaryMetric,
      ...(await campaignExperimentObservations(
        this.prisma,
        scope,
        {
          startsAt,
          endsAt,
          senderId: experiment.senderId ?? null,
          controlPercent: experiment.controlPercent,
          primaryMetric,
          secondaryMetric,
          timeZone: experiment.timeZone ?? 'UTC',
          previousWindows,
        },
        now,
      )),
    };
  }

  private async previousTimingWindows(
    scope: { tenantId: string; campaignId: string; revision: number },
    experiment: NonNullable<StoredExperimentRun['experiment']>,
  ): Promise<ExperimentObservationWindow[]> {
    const executions = await this.prisma.marketingCampaignSimulation.findMany({
      where: {
        tenantId: scope.tenantId,
        campaignId: scope.campaignId,
        revision: { lt: scope.revision },
      },
      orderBy: { revision: 'desc' },
      take: 24,
      select: { revision: true, scheduledAt: true, result: true },
    });
    const comparableKey = (
      value: NonNullable<StoredExperimentRun['experiment']>,
    ) =>
      JSON.stringify([
        value.senderId,
        value.timeZone ?? 'UTC',
        value.objective,
        value.templateIdA,
        value.templateIdB,
        value.controlPercent,
        value.measurement.durationDays,
        value.measurement.primaryMetric,
        value.measurement.secondaryMetric,
      ]);
    const key = comparableKey(experiment);
    const windows: ExperimentObservationWindow[] = [];
    let nextRevision = scope.revision;
    for (const execution of executions) {
      const previous = execution.result as StoredExperimentRun | null;
      if (
        previous?.nextSchedule?.revision !== nextRevision ||
        !previous.experiment?.measurement ||
        comparableKey(previous.experiment) !== key
      )
        break;
      windows.push({
        revision: execution.revision,
        startsAt: execution.scheduledAt,
        endsAt: new Date(
          execution.scheduledAt.getTime() +
            experiment.measurement.durationDays * 86_400_000,
        ),
      });
      nextRevision = execution.revision;
    }
    return windows;
  }

  // Internal handoff for a trusted dispatcher after durable outbound persistence.
  // This operation cannot send or grant credit without a signed delivery receipt.
  async bindExperimentMessage(
    tenantId: string,
    id: string,
    revision: number,
    messageId: string,
    referenceId?: string,
  ) {
    const { scope, experiment, startsAt, endsAt } =
      await this.experimentRevision(tenantId, id, revision);
    const channelId = experiment.senderId;
    if (!channelId)
      throw new ConflictException(
        'La revisión no conserva el emisor del experimento.',
      );
    return this.prisma.$transaction(async (tx) => {
      const message = await tx.message.findFirst({
        where: {
          id: messageId,
          direction: 'OUTBOUND',
          createdAt: { gte: startsAt, lt: endsAt },
          conversation: {
            tenantId,
            channelId,
            channel: { tenantId, type: 'WHATSAPP' },
          },
        },
        select: {
          externalId: true,
          createdAt: true,
          conversation: { select: { externalThreadId: true } },
        },
      });
      const threadId = message?.conversation.externalThreadId;
      const recipientKey = threadId && whatsappRecipientKey(tenantId, threadId);
      if (!recipientKey || !message?.externalId?.trim()) {
        throw new NotFoundException(
          'Mensaje saliente del experimento no encontrado.',
        );
      }
      const assignmentKey = { ...scope, recipientKey };
      const assignment =
        await tx.marketingCampaignSimulationRecipient.findUnique({
          where: { tenantId_campaignId_revision_recipientKey: assignmentKey },
        });
      const group = assignment?.experimentGroup;
      if (
        !assignment ||
        !group ||
        group === 'CONTROL' ||
        message.createdAt < assignment.executedAt
      ) {
        throw new ConflictException(
          'El mensaje no corresponde a una asignación expuesta.',
        );
      }
      if (referenceId) {
        const reference = await tx.marketingReference.findFirst({
          where: {
            ...scope,
            id: referenceId,
            variant: group,
            channel: 'WHATSAPP',
            createdAt: { lte: message.createdAt },
            expiresAt: { gt: message.createdAt },
          },
          select: { id: true },
        });
        if (!reference)
          throw new ConflictException(
            'La referencia no corresponde a la variante asignada.',
          );
      }
      const binding = {
        ...assignmentKey,
        channelId,
        messageId,
        providerMessageId: message.externalId,
        referenceId: referenceId ?? null,
      };
      await tx.marketingExperimentExposure.createMany({
        data: [binding],
        skipDuplicates: true,
      });
      const stored = await tx.marketingExperimentExposure.findFirst({
        where: binding,
        select: { revision: true },
      });
      if (!stored)
        throw new ConflictException(
          'La asignación o el mensaje ya tiene otro vínculo.',
        );
      return stored;
    });
  }

  private async experimentRevision(
    tenantId: string,
    id: string,
    revision: number,
  ) {
    const scope = { tenantId, campaignId: id, revision };
    const execution = await this.prisma.marketingCampaignSimulation.findUnique({
      where: { tenantId_campaignId_revision: scope },
      select: { scheduledAt: true, result: true },
    });
    const result = execution?.result as StoredExperimentRun | null | undefined;
    const experiment = result?.experiment;
    if (!execution || !experiment?.measurement) {
      throw new NotFoundException(
        'Experimento no encontrado en esta revisión.',
      );
    }
    const startsAt = execution.scheduledAt;
    const endsAt = new Date(
      startsAt.getTime() + experiment.measurement.durationDays * 86_400_000,
    );
    return { scope, experiment, startsAt, endsAt };
  }

  async executeSimulation(tenantId: string, id: string, revision: number) {
    const campaign = await this.read(tenantId, id);
    if (campaign.revision !== revision) {
      throw new ConflictException('El borrador de campaña cambió.');
    }
    if (campaign.status !== 'DRAFT') {
      throw new ConflictException('La programación está pausada o cancelada.');
    }
    if (campaign.simulationJob?.status === 'FAILED') {
      throw new ConflictException(
        'Usa el reintento de la simulación para recuperar el fallo técnico.',
      );
    }
    const { scheduledAt } = campaign;
    if (!scheduledAt || scheduledAt.getTime() > Date.now()) {
      throw new ConflictException({
        code: 'CAMPAIGN_NOT_DUE',
        message:
          'La ejecución simulada está disponible cuando llegue la hora programada.',
      });
    }
    const key = {
      tenantId_campaignId_revision: { tenantId, campaignId: id, revision },
    };
    const existing = await this.prisma.marketingCampaignSimulation.findUnique({
      where: key,
    });
    if (existing) return existing;

    const validation = await this.validateCampaign(campaign, 'EXECUTION');
    return this.prisma.$transaction(async (tx) => {
      const current = await this.lockRevision(tx, tenantId, id, revision);
      if (current.status !== 'DRAFT') {
        throw new ConflictException(
          'La programación está pausada o cancelada.',
        );
      }
      const existing = await tx.marketingCampaignSimulation.findUnique({
        where: key,
      });
      if (existing) return existing;

      const failedJob = await tx.marketingCampaignSimulationJob.count({
        where: { tenantId, campaignId: id, revision, status: 'FAILED' },
      });
      if (failedJob)
        throw new ConflictException(
          'La simulación requiere un reintento manual.',
        );
      // Serialize only the final frequency decision, after the CRM and consent reads.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'campaign-frequency:' + tenantId}, 0))`;
      const executedAt = new Date();
      const {
        response: check,
        recipientKeys,
        remaining,
        pending,
      } = await this.applyFrequency(tx, campaign, validation, executedAt);
      const missed =
        check.valid &&
        !!campaign.recurrence &&
        !campaign.batchAnchor &&
        executedAt.getTime() - scheduledAt.getTime() > 3_600_000;
      if (missed) {
        check.issues.push({
          code: 'SCHEDULE_MISSED',
          message:
            'La fecha de esta serie venció hace más de una hora y se omitió.',
        });
      }
      const hoursIssue =
        check.valid && !missed && check.schedule
          ? scheduleHoursIssue(check.schedule, executedAt)
          : null;
      if (hoursIssue) {
        check.issues.push({
          code: hoursIssue,
          message: campaignScheduleMessages[hoursIssue],
        });
      }
      const schedule = check.schedule;
      const continuation =
        schedule && check.valid && !hoursIssue && !missed && remaining.length
          ? nextBatch(
              schedule,
              executedAt,
              campaign.dailyLimit !== null &&
                check.batch!.used + recipientKeys.length >= campaign.dailyLimit,
            )
          : null;
      if (
        remaining.length &&
        !continuation &&
        check.valid &&
        !hoursIssue &&
        !missed
      ) {
        check.issues.push({
          code: 'CAMPAIGN_BATCH_UNAVAILABLE',
          message: 'No se encontró una hora válida para el siguiente lote.',
        });
      }
      const completed = check.issues.length === 0;
      const next = continuation
        ? {
            ...continuation,
            remainingOccurrences: campaign.remainingOccurrences,
          }
        : schedule && (completed || missed)
          ? nextOccurrence(
              {
                ...schedule,
                localDateTime: campaign.batchAnchor ?? schedule.localDateTime,
              },
              executedAt,
            )
          : null;
      const progress = {
        batchAnchor: continuation
          ? (campaign.batchAnchor ?? schedule!.localDateTime)
          : null,
        batchProcessed: continuation
          ? campaign.batchProcessed + recipientKeys.length
          : 0,
      };
      const scope = { tenantId, campaignId: id };
      const experiment = campaignExperimentSnapshot(
        campaign,
        completed ? recipientKeys : [],
        scheduledAt,
      );
      const result = {
        mode: check.mode,
        batch: check.batch && {
          ...check.batch,
          size: completed ? recipientKeys.length : 0,
        },
        nextSchedule: next && {
          scheduledAt: next.scheduledAt.toISOString(),
          localDateTime: next.scheduleLocalDateTime,
          timeZone: campaign.scheduleTimeZone,
          remainingOccurrences: next.remainingOccurrences,
          ...progress,
          revision: revision + 1,
        },
        audience: check.audience,
        cost: check.cost,
        simulatedRecipients: completed ? recipientKeys.length : 0,
        issues: check.issues,
        warnings: check.warnings,
        dispatch: check.dispatch,
        ...(experiment && {
          experiment: {
            ...experiment,
            senderId: campaign.senderId,
            timeZone: campaign.scheduleTimeZone,
          },
        }),
      };
      const execution = await tx.marketingCampaignSimulation.create({
        data: {
          tenantId,
          campaignId: id,
          revision,
          scheduledAt,
          executedAt,
          status: completed ? 'COMPLETED' : 'BLOCKED',
          result,
        },
      });
      if (completed) {
        for (const batch of batches(recipientKeys)) {
          await tx.marketingCampaignSimulationRecipient.createMany({
            data: batch.map((recipientKey) => ({
              tenantId,
              campaignId: id,
              revision,
              recipientKey,
              executedAt,
              purchaseSegment: experiment
                ? validation.audience?.purchaseSegments.get(recipientKey)
                : null,
              experimentGroup:
                experiment &&
                campaignExperimentGroup(
                  tenantId,
                  id,
                  recipientKey,
                  experiment.controlPercent,
                ),
            })),
          });
        }
      }
      if (campaign.batchAnchor) {
        const keep = new Set(continuation ? remaining : []);
        const remove = pending
          .filter((row) => !keep.has(row.recipientKey))
          .map((row) => row.recipientKey);
        for (const batch of batches(remove)) {
          await tx.marketingCampaignPendingRecipient.deleteMany({
            where: { ...scope, recipientKey: { in: batch } },
          });
        }
      } else if (continuation) {
        for (const batch of batches(remaining)) {
          await tx.marketingCampaignPendingRecipient.createMany({
            data: batch.map((recipientKey) => ({ ...scope, recipientKey })),
          });
        }
      }
      if (next) {
        await tx.marketingCampaign.update({
          where: { tenantId_id: { tenantId, id } },
          data: { ...next, ...progress, revision: { increment: 1 } },
        });
        const job = {
          revision: revision + 1,
          dueAt: next.scheduledAt,
          status: 'PENDING' as const,
        };
        await tx.marketingCampaignSimulationJob.upsert({
          where: { tenantId_campaignId: scope },
          create: { ...scope, ...job },
          update: job,
        });
      } else {
        if (campaign.batchAnchor) {
          await tx.marketingCampaign.update({
            where: { tenantId_id: { tenantId, id } },
            data: progress,
          });
        }
        await tx.marketingCampaignSimulationJob.updateMany({
          where: { tenantId, campaignId: id, revision },
          data: { status: 'COMPLETED' },
        });
      }
      return execution;
    });
  }

  async simulate(
    tenantId: string,
    id: string,
    revision: number,
    experimentControlPercent?: number,
  ) {
    const campaign = await this.read(tenantId, id);
    if (campaign.revision !== revision) {
      throw new ConflictException('El borrador de campaña cambió.');
    }
    const validation = await this.validateCampaign(campaign, 'PREVIEW');
    const { response, recipientKeys, remaining } = await this.applyFrequency(
      this.prisma,
      campaign,
      validation,
      new Date(),
      true,
    );
    const control =
      campaign.experimentControlPercent ?? experimentControlPercent;
    if (control === undefined || !response.valid) return response;
    const sample = [...recipientKeys, ...remaining];
    const savedExperiment = campaignExperimentSnapshot(
      campaign,
      sample,
      campaign.scheduledAt,
    );
    return {
      ...response,
      experiment: savedExperiment
        ? { ...savedExperiment, variantBPreview: validation.variantBPreview }
        : {
            objective: campaign.objective,
            ...previewCampaignExperiment(tenantId, id, sample, control),
          },
    };
  }

  private async validateCampaign(
    campaign: MarketingCampaign,
    purpose: 'PREVIEW' | 'EXECUTION',
  ) {
    const { tenantId, id, revision } = campaign;
    const issues: { code: string; message: string }[] = [];
    const warnings: typeof issues = [];
    if (campaign.status !== 'DRAFT') {
      issues.push({
        code:
          campaign.status === 'PAUSED'
            ? 'CAMPAIGN_PAUSED'
            : 'CAMPAIGN_CANCELLED',
        message:
          campaign.status === 'PAUSED'
            ? 'La programación está pausada.'
            : 'La programación está cancelada.',
      });
    }
    let hasSyntheticRate = false;
    let preview: ReturnType<typeof validateCampaignContent>['preview'] = null;
    let variantBPreview: ReturnType<typeof validateCampaignContent>['preview'] =
      null;
    const { senderId, audienceId, templateId, templateWabaId } = campaign;
    let audience: Awaited<
      ReturnType<MarketingAudienceService['previewForSender']>
    > | null = null;
    if (!campaign.objective)
      issues.push({
        code: 'OBJECTIVE_REQUIRED',
        message: 'Selecciona un objetivo.',
      });
    if (!senderId)
      issues.push({
        code: 'SENDER_REQUIRED',
        message: 'Selecciona una cuenta emisora.',
      });
    if (!audienceId)
      issues.push({
        code: 'AUDIENCE_REQUIRED',
        message: 'Selecciona una audiencia.',
      });
    if (!templateId)
      issues.push({
        code: 'TEMPLATE_REQUIRED',
        message: 'Selecciona una plantilla.',
      });

    if (senderId) {
      try {
        const catalog = await this.catalog.inspect(tenantId, senderId);
        const controls = await this.controls.inspect(tenantId, senderId);
        if (controls.senderPaused || controls.tenantPaused) {
          issues.push({
            code: 'MARKETING_PAUSED',
            message: 'El comercio o el emisor tiene Marketing en pausa.',
          });
        }
        const template =
          templateId && templateWabaId === catalog.wabaId
            ? findTemplate(catalog.templates, templateId)
            : undefined;
        if (templateId && !template) {
          issues.push({
            code: 'TEMPLATE_UNAVAILABLE',
            message:
              'La plantilla ya no figura en el catálogo de esta cuenta. Vuelve a seleccionarla.',
          });
        } else if (template) {
          hasSyntheticRate =
            template.category === 'MARKETING' && template.status === 'APPROVED';
          if (
            template.status !== 'APPROVED' ||
            template.category !== 'MARKETING'
          ) {
            issues.push({
              code: 'TEMPLATE_NOT_ELIGIBLE',
              message: 'Selecciona una plantilla de Marketing aprobada.',
            });
          }
          const content = validateCampaignContent(
            campaignContentRequirements(template),
            campaign.templateVariables,
            campaign.headerMediaFormat,
            campaign.headerMediaUrl,
          );
          issues.push(...content.issues);
          preview = content.preview;
          const quality = template.quality_score;
          if (
            quality &&
            typeof quality === 'object' &&
            !Array.isArray(quality) &&
            quality.score === 'RED'
          ) {
            warnings.push({
              code: 'TEMPLATE_LOW_QUALITY',
              message: 'La plantilla tiene una calificación de calidad baja.',
            });
          }
        }
        if (campaign.experimentTemplateId) {
          const alternative =
            templateWabaId === catalog.wabaId
              ? findTemplate(catalog.templates, campaign.experimentTemplateId)
              : undefined;
          if (
            alternative?.category !== 'MARKETING' ||
            alternative.status !== 'APPROVED'
          ) {
            issues.push({
              code: 'EXPERIMENT_TEMPLATE_NOT_ELIGIBLE',
              message:
                'La variante B requiere una plantilla de Marketing aprobada del emisor.',
            });
          } else {
            const content = validateCampaignContent(
              campaignContentRequirements(alternative),
              campaign.templateVariables,
              campaign.headerMediaFormat,
              campaign.headerMediaUrl,
            );
            issues.push(
              ...content.issues.map((issue) => ({
                code: `EXPERIMENT_${issue.code}`,
                message: `Variante B · ${issue.message}`,
              })),
            );
            variantBPreview = content.preview;
          }
        }
        if (audienceId) {
          try {
            audience = await this.audiences.previewForSender(
              tenantId,
              audienceId,
              senderId,
            );
            if (!audience.eligibleRecipientKeys.length)
              issues.push({
                code: 'NO_ELIGIBLE_RECIPIENTS',
                message:
                  'La audiencia no tiene destinatarios elegibles para este emisor.',
              });
          } catch (error) {
            if (!(error instanceof NotFoundException)) throw error;
            issues.push({
              code: 'AUDIENCE_UNAVAILABLE',
              message: 'La audiencia guardada ya no está disponible.',
            });
          }
        }
      } catch (error) {
        if (!(
          error instanceof NotFoundException ||
          error instanceof ConflictException ||
          error instanceof ForbiddenException
        ))
          throw error;
        issues.push({
          code: 'SENDER_UNAVAILABLE',
          message:
            'El emisor de WhatsApp no está disponible para la simulación.',
        });
      }
    }
    const latest = await this.readDraft(tenantId, id);
    if (latest.revision !== revision)
      throw new ConflictException('El borrador de campaña cambió.');
    const { scheduledAt, scheduleLocalDateTime, scheduleTimeZone } = latest;
    const schedule =
      scheduledAt && scheduleLocalDateTime && scheduleTimeZone
        ? {
            scheduledAt,
            localDateTime: scheduleLocalDateTime,
            timeZone: scheduleTimeZone,
            window:
              latest.windowStart && latest.windowEnd
                ? { start: latest.windowStart, end: latest.windowEnd }
                : null,
            quietHours:
              latest.quietStart && latest.quietEnd
                ? { start: latest.quietStart, end: latest.quietEnd }
                : null,
            dailyLimit: latest.dailyLimit,
            batchSize: latest.batchSize,
            batchIntervalMinutes: latest.batchIntervalMinutes,
            recurrence: latest.recurrence,
            remainingOccurrences: latest.remainingOccurrences,
          }
        : null;
    if (schedule) {
      const resolved = resolveCampaignSchedule(schedule);
      const code =
        resolved.issue ||
        resolved.scheduledAt.getTime() !== schedule.scheduledAt.getTime()
          ? 'SCHEDULE_CHANGED'
          : purpose === 'PREVIEW' &&
              schedule.scheduledAt.getTime() <= Date.now()
            ? 'SCHEDULE_PAST'
            : scheduleHoursIssue(schedule);
      if (code) issues.push({ code, message: campaignScheduleMessages[code] });
    }
    return {
      audience,
      hasSyntheticRate,
      schedule,
      preview,
      variantBPreview,
      issues,
      warnings,
    };
  }

  private async applyFrequency(
    db: Prisma.TransactionClient,
    campaign: MarketingCampaign,
    validation: Awaited<
      ReturnType<MarketingCampaignService['validateCampaign']>
    >,
    now: Date,
    previewOnly = false,
  ) {
    const { tenantId, revision, frequencyLimit, budgetCents } = campaign;
    const { audience, hasSyntheticRate, schedule, preview, issues, warnings } =
      validation;
    const scope = { tenantId, campaignId: campaign.id };
    const pending = campaign.batchAnchor
      ? await db.marketingCampaignPendingRecipient.findMany({
          where: scope,
          select: { recipientKey: true },
        })
      : [];
    const allowed = new Set(pending.map((row) => row.recipientKey));
    const candidates = (audience?.eligibleRecipientKeys ?? []).filter(
      (key) => !campaign.batchAnchor || allowed.has(key),
    );
    const excluded = new Set<string>();
    if (frequencyLimit !== null) {
      const cutoff = new Date(now.getTime() - 86_400_000);
      for (const batch of batches(candidates)) {
        const counts = await db.marketingCampaignSimulationRecipient.groupBy({
          by: ['recipientKey'],
          where: {
            tenantId,
            recipientKey: { in: batch },
            executedAt: { gt: cutoff, lte: now },
          },
          _count: { _all: true },
        });
        for (const row of counts) {
          if (row._count._all >= frequencyLimit) excluded.add(row.recipientKey);
        }
      }
    }
    const recipientKeys = candidates.filter((key) => !excluded.has(key)).sort();
    if (
      campaign.batchAnchor &&
      !candidates.length &&
      audience?.eligibleRecipientKeys.length
    ) {
      issues.push({
        code: 'CAMPAIGN_BATCH_EMPTY',
        message:
          'Los destinatarios pendientes ya no cumplen los criterios de la campaña.',
      });
    }
    if (excluded.size && !recipientKeys.length) {
      issues.push({
        code: 'CAMPAIGN_FREQUENCY_LIMIT',
        message:
          'Todos los destinatarios con consentimiento alcanzaron el límite de las últimas 24 horas.',
      });
    }
    const cost = simulateCampaignCost(
      hasSyntheticRate && audience
        ? campaign.batchProcessed + recipientKeys.length
        : null,
      budgetCents,
    );
    if (cost.exceedsBudget) {
      issues.push({
        code: 'CAMPAIGN_BUDGET_EXCEEDED',
        message:
          'El coste simulado supera el presupuesto máximo de la campaña.',
      });
    }
    const dailyLimit = campaign.dailyLimit;
    const day =
      schedule && dailyLimit
        ? localDay(previewOnly ? schedule.scheduledAt : now, schedule.timeZone)
        : null;
    let used = 0;
    if (day && schedule) {
      const [count] = await db.$queryRaw<{ used: number }[]>`
        SELECT count(*)::int AS used FROM "MarketingCampaignSimulationRecipient"
        WHERE "tenantId" = ${tenantId} AND "campaignId" = ${campaign.id}
          AND "executedAt" BETWEEN ${new Date(now.getTime() - 26 * 3_600_000)} AND ${now}
          AND timezone(${schedule.timeZone}, "executedAt")::date = ${day}::date
      `;
      used = count.used;
    }
    const available =
      dailyLimit === null
        ? recipientKeys.length
        : Math.max(0, dailyLimit - used);
    const size = Math.min(
      recipientKeys.length,
      campaign.batchSize ?? recipientKeys.length,
      available,
    );
    if (recipientKeys.length && !size) {
      issues.push({
        code: 'CAMPAIGN_DAILY_LIMIT',
        message: 'La campaña alcanzó su límite diario de destinatarios.',
      });
    }
    const batch =
      dailyLimit || campaign.batchSize
        ? {
            day,
            dailyLimit,
            used,
            size,
            pending: recipientKeys.length - size,
            processed: campaign.batchProcessed,
          }
        : null;
    const response = {
      batch,
      mode: 'SIMULATED' as const,
      cost,
      schedule,
      revision,
      valid: issues.length === 0,
      audience: audience && {
        revision: audience.revision,
        selected: audience.selected,
        eligible: recipientKeys.length,
        excluded: audience.selected - recipientKeys.length,
        frequencyLimit,
        excludedByFrequency: excluded.size,
      },
      preview,
      issues,
      warnings,
      dispatch: {
        decision: 'DENY' as const,
        reason: 'DISPATCH_DISABLED' as const,
      },
    };
    return {
      response,
      recipientKeys: recipientKeys.slice(0, size),
      remaining: recipientKeys.slice(size),
      pending,
    };
  }
}
