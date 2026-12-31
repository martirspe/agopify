import {
  BadRequestException,
  Optional,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  MarketingAutomationEventType,
  Prisma,
  type MarketingAutomationEvent,
  type MarketingAutomationTrigger,
} from '@prisma/client';
import { PlanLimitsService } from '../billing/plan-limits.service';
import { PrismaService } from '../prisma/prisma.service';
import { automationRecipes } from './marketing-automation-recipes';
import { refreshDomainFacts } from './marketing-automation-live-facts';

import {
  defaultConditions,
  evaluateConditions,
  sameFacts,
  validateConditions,
  validateFacts,
  type Conditions,
  type Facts,
} from './marketing-automation-conditions';

import {
  simulateActions,
  validateActions,
  type AutomationAction,
} from './marketing-automation-actions';

type ExecutionKey = { tenantId: string; eventId: string; triggerId: string };
type ExecutionCheckpoint = {
  nextOffset?: number;
  facts: Facts;
  virtualTime: string;
  expiresAt: string;
};

const executionBatchSize = 50;
const executionMaxAgeMs = 21 * 24 * 60 * 60_000;

type EventKind = { type: MarketingAutomationEventType; customName?: string };
type TriggerDraft = EventKind & {
  name: string;
  conditions?: Conditions;
  actions?: AutomationAction[];
};
type SyntheticEvent = EventKind & {
  eventId: string;
  subjectKey: string;
  occurredAt: string;
  facts?: Record<string, unknown>;
};

const matchDetails = {
  matches: {
    orderBy: { triggerId: 'asc' },
    select: {
      evaluation: true,
      actionResults: true,
      executionStatus: true,
      resumeAt: true,
      publication: { select: { triggerId: true, name: true, version: true } },
    },
  },
} satisfies Prisma.MarketingAutomationEventInclude;

@Injectable()
export class MarketingAutomationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly limits: PlanLimitsService,
    @Optional() private readonly config?: ConfigService,
  ) {}

  private async assertAccess(tenantId: string) {
    if (!(await this.limits.canAccessMarketing(tenantId))) {
      throw new ForbiddenException(
        'Marketing requiere un plan activo desde Crece.',
      );
    }
  }

  private eventKind({ type, customName }: EventKind) {
    if ((type === 'CUSTOM') !== !!customName) {
      throw new BadRequestException(
        'Indica un nombre solo para los eventos personalizados.',
      );
    }
    return { type, customName: customName ?? '' };
  }

  private draftData(input: TriggerDraft) {
    const name = input.name.trim();
    if (!name)
      throw new BadRequestException('Indica el nombre del disparador.');
    const conditions = input.conditions ?? defaultConditions;
    const actions = input.actions ?? [];
    validateConditions(conditions);
    validateActions(actions);
    return { name, ...this.eventKind(input), conditions, actions };
  }

  async listRecipes(tenantId: string) {
    await this.assertAccess(tenantId);
    return { items: automationRecipes };
  }

  async createRecipeDraft(tenantId: string, key: string) {
    await this.assertAccess(tenantId);
    const recipe = automationRecipes.find((item) => item.key === key);
    if (!recipe)
      throw new NotFoundException(
        'Automatización preconfigurada no encontrada.',
      );
    return this.prisma.marketingAutomationTrigger.create({
      data: { tenantId, ...this.draftData(recipe) },
    });
  }

  async createTrigger(
    tenantId: string,
    input: TriggerDraft & { publish?: boolean },
  ) {
    await this.assertAccess(tenantId);
    const data = this.draftData(input);
    return this.prisma.$transaction(async (tx) => {
      const draft = await tx.marketingAutomationTrigger.create({
        data: { tenantId, ...data },
      });
      return input.publish === false ? draft : this.publishDraft(tx, draft);
    });
  }

  async updateTrigger(
    tenantId: string,
    id: string,
    input: TriggerDraft & { draftRevision: number },
  ) {
    await this.assertAccess(tenantId);
    const data = this.draftData(input);
    return this.prisma.$transaction(async (tx) => {
      const draft = await this.lockDraft(tx, tenantId, id, input.draftRevision);
      return tx.marketingAutomationTrigger.update({
        where: { tenantId_id: { tenantId, id } },
        data: { ...data, draftRevision: draft.draftRevision + 1 },
      });
    });
  }

  async publishTrigger(tenantId: string, id: string, revision: number) {
    await this.assertAccess(tenantId);
    return this.prisma.$transaction(async (tx) => {
      const draft = await this.lockDraft(tx, tenantId, id, revision);
      const published = await tx.marketingAutomationVersion.findUnique({
        where: {
          tenantId_triggerId_draftRevision: {
            tenantId,
            triggerId: id,
            draftRevision: revision,
          },
        },
      });
      return published ? draft : this.publishDraft(tx, draft);
    });
  }

  private async lockDraft(
    tx: Prisma.TransactionClient,
    tenantId: string,
    id: string,
    revision: number,
  ) {
    const [row] = await tx.$queryRaw<{ draftRevision: number }[]>`
      SELECT "draftRevision" FROM "MarketingAutomationTrigger"
      WHERE "tenantId" = ${tenantId} AND "id" = ${id}
      FOR UPDATE
    `;
    if (!row) throw new NotFoundException('Disparador no encontrado.');
    if (row.draftRevision !== revision) {
      throw new ConflictException('El borrador del disparador cambió.');
    }
    return tx.marketingAutomationTrigger.findUniqueOrThrow({
      where: { tenantId_id: { tenantId, id } },
    });
  }

  private async publishDraft(
    tx: Prisma.TransactionClient,
    draft: MarketingAutomationTrigger,
  ) {
    const {
      tenantId,
      id,
      draftRevision,
      name,
      type,
      customName,
      conditions,
      actions,
    } = draft;
    const version = (draft.publishedVersion ?? 0) + 1;
    await tx.marketingAutomationVersion.create({
      data: {
        tenantId,
        triggerId: id,
        version,
        draftRevision,
        name,
        type,
        customName,
        conditions: conditions as Conditions,
        actions: actions as AutomationAction[],
      },
    });
    return tx.marketingAutomationTrigger.update({
      where: { tenantId_id: { tenantId, id } },
      data: { publishedVersion: version },
    });
  }

  async readVersion(tenantId: string, triggerId: string, version: number) {
    await this.assertAccess(tenantId);
    if (version < 1 || version > 2147483647) {
      throw new NotFoundException('Versión publicada no encontrada.');
    }
    const published = await this.prisma.marketingAutomationVersion.findUnique({
      where: { tenantId_triggerId_version: { tenantId, triggerId, version } },
    });
    if (!published)
      throw new NotFoundException('Versión publicada no encontrada.');
    return published;
  }

  async simulationMetrics(
    tenantId: string,
    triggerId: string,
    version: number,
  ) {
    await this.readVersion(tenantId, triggerId, version);
    const [metrics] = await this.prisma.$queryRaw<
      {
        evaluated: number;
        matched: number;
        completed: number;
        waiting: number;
        cancelled: number;
        expired: number;
        goalEvaluated: number;
        goalReached: number;
      }[]
    >`
      WITH runs AS (
        SELECT "executionStatus" AS status,
          evaluation @> '{"passed":true}' AS matched,
          "actionResults" AS actions
        FROM "MarketingAutomationMatch"
        WHERE "tenantId" = ${tenantId} AND "triggerId" = ${triggerId}
          AND version = ${version}
      )
      SELECT count(*)::int AS evaluated,
        count(*) FILTER (WHERE matched)::int AS matched,
        count(*) FILTER (WHERE matched AND status = 'COMPLETED')::int AS completed,
        count(*) FILTER (WHERE matched AND status = 'WAITING')::int AS waiting,
        count(*) FILTER (WHERE matched AND status = 'CANCELLED')::int AS cancelled,
        count(*) FILTER (WHERE matched AND status = 'EXPIRED')::int AS expired,
        count(*) FILTER (WHERE matched AND (
          actions @> '[{"goal":{"reached":true}}]' OR
          actions @> '[{"goal":{"reached":false}}]'
        ))::int AS "goalEvaluated",
        count(*) FILTER (WHERE matched AND actions @> '[{"goal":{"reached":true}}]')::int AS "goalReached"
      FROM runs
    `;
    return {
      mode: 'SIMULATED',
      version,
      ...metrics,
      goalRate: metrics.goalEvaluated
        ? metrics.goalReached / metrics.goalEvaluated
        : null,
    };
  }

  async listTriggers(tenantId: string, after?: string) {
    await this.assertAccess(tenantId);
    const rows = await this.prisma.marketingAutomationTrigger.findMany({
      where: { tenantId, ...(after && { id: { gt: after } }) },
      orderBy: { id: 'asc' },
      take: 51,
    });
    const items = rows.slice(0, 50);
    return { items, nextCursor: rows.length > 50 ? items[49].id : null };
  }

  async scheduleEvent(tenantId: string, id: string, occurredAt: Date) {
    await this.assertAccess(tenantId);
    if (
      this.config?.get('MARKETING_AUTOMATION_DOMAIN_EVENTS_ENABLED') !== 'true'
    ) {
      throw new ForbiddenException(
        'La programación de eventos de dominio está desactivada.',
      );
    }
    const eventId = id.toLowerCase();
    const identity = { tenantId, eventId };
    return this.prisma.$transaction(async (tx) => {
      const where = { tenantId_eventId: identity };
      const existing = await tx.marketingAutomationEvent.findUnique({ where });
      if (!existing) {
        if (occurredAt.getTime() <= Date.now()) {
          throw new BadRequestException('Elige una fecha futura en UTC.');
        }
        await tx.marketingAutomationEvent.createMany({
          data: {
            ...identity,
            type: 'SCHEDULED_DATE',
            subjectKey: `schedule:${eventId}`,
            occurredAt,
            domainPendingAt: occurredAt,
            domainEvent: true,
          },
          skipDuplicates: true,
        });
      }
      const saved =
        existing ??
        (await tx.marketingAutomationEvent.findUniqueOrThrow({ where }));
      if (
        !saved.domainEvent ||
        saved.type !== 'SCHEDULED_DATE' ||
        saved.occurredAt.getTime() !== occurredAt.getTime()
      ) {
        throw new ConflictException(
          'El identificador ya corresponde a otro evento.',
        );
      }
      return {
        eventId,
        occurredAt,
        pending: saved.domainPendingAt !== null,
        dispatch: { decision: 'DENY' },
      };
    });
  }

  async simulateEvent(tenantId: string, input: SyntheticEvent) {
    await this.assertAccess(tenantId);
    const kind = this.eventKind(input);
    const occurredAt = new Date(input.occurredAt);
    const facts = validateFacts(input.facts ?? {});
    const identity = { tenantId, eventId: input.eventId.toLowerCase() };
    const where = { tenantId_eventId: identity };

    return this.prisma.$transaction(
      async (tx) => {
        const inserted = await tx.marketingAutomationEvent.createMany({
          data: {
            ...identity,
            ...kind,
            occurredAt,
            subjectKey: input.subjectKey,
            facts,
          },
          skipDuplicates: true,
        });
        if (inserted.count) {
          await this.evaluateEvent(
            tx,
            { ...identity, ...kind, occurredAt },
            facts,
          );
        }

        const event = await tx.marketingAutomationEvent.findUniqueOrThrow({
          where,
          include: matchDetails,
        });
        if (
          event.domainEvent ||
          event.type !== kind.type ||
          event.customName !== kind.customName ||
          event.subjectKey !== input.subjectKey ||
          !sameFacts(event.facts as Facts, facts) ||
          event.occurredAt.getTime() !== occurredAt.getTime()
        ) {
          throw new ConflictException(
            'El identificador ya corresponde a otro evento sintético.',
          );
        }
        return this.result(event);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }

  async consumeDomainEvents() {
    await this.prisma.$queryRaw`
      SELECT materialize_marketing_conversation_abandonments(${executionBatchSize}::integer)
    `;
    await this.prisma.$queryRaw`
      SELECT materialize_marketing_anonymous_abandonments(${executionBatchSize}::integer)
    `;
    await this.prisma.$queryRaw`
      SELECT materialize_marketing_cart_abandonments(${executionBatchSize}::integer)
    `;
    for (let index = 0; index < executionBatchSize; index++) {
      const consumed = await this.prisma.$transaction(async (tx) => {
        const [event] = await tx.$queryRaw<MarketingAutomationEvent[]>`
          SELECT * FROM "MarketingAutomationEvent"
          WHERE "domainPendingAt" <= statement_timestamp()
          ORDER BY "domainPendingAt", "tenantId", "eventId"
          LIMIT 1 FOR UPDATE SKIP LOCKED
        `;
        if (!event) return false;

        const { tenantId, eventId } = event;
        if (await this.limits.canAccessMarketing(tenantId, tx)) {
          await this.evaluateEvent(
            tx,
            event,
            validateFacts(event.facts as Facts),
          );
        }
        await tx.marketingAutomationEvent.update({
          where: { tenantId_eventId: { tenantId, eventId } },
          data: { domainPendingAt: null },
        });
        return true;
      });
      if (!consumed) return;
    }
  }

  private async evaluateEvent(
    tx: Prisma.TransactionClient,
    event: Pick<
      MarketingAutomationEvent,
      'tenantId' | 'eventId' | 'type' | 'customName' | 'occurredAt'
    > & { domainEvent?: boolean },
    facts: Facts,
  ) {
    const { tenantId, eventId, type, customName, occurredAt, domainEvent } =
      event;
    const kind = { type, customName };
    const triggers = await tx.marketingAutomationVersion.findMany({
      where: {
        tenantId,
        ...kind,
        activeFor: { some: { tenantId } },
        ...(domainEvent && { publishedAt: { lte: occurredAt } }),
      },
      select: {
        triggerId: true,
        version: true,
        conditions: true,
        actions: true,
      },
    });
    if (!triggers.length && kind.type === 'CUSTOM') {
      throw new BadRequestException(
        'Publica un disparador para autorizar este evento personalizado.',
      );
    }
    if (triggers.length) {
      await tx.marketingAutomationMatch.createMany({
        data: triggers.map(({ triggerId, version, conditions, actions }) => {
          const evaluation = evaluateConditions(
            conditions as Conditions,
            facts,
          );
          return {
            tenantId,
            eventId,
            triggerId,
            version,
            evaluation,
            ...this.runSteps(
              actions as AutomationAction[],
              {
                facts,
                virtualTime: occurredAt.toISOString(),
                expiresAt: new Date(
                  Date.now() + executionMaxAgeMs,
                ).toISOString(),
              },
              evaluation.passed,
              [],
              new Date(),
            ),
          };
        }),
      });
    }
  }

  private runSteps(
    actions: AutomationAction[],
    checkpoint: ExecutionCheckpoint,
    eligible: boolean,
    previous: Prisma.JsonArray,
    now: Date,
  ) {
    const segment = simulateActions(
      actions,
      eligible,
      checkpoint.facts,
      new Date(checkpoint.virtualTime),
      checkpoint.nextOffset ?? previous.length,
    );
    const actionResults = [...previous, ...segment.actionResults];
    if (segment.waitMinutes === null) {
      return {
        executionStatus: 'COMPLETED' as const,
        resumeAt: null,
        checkpoint: Prisma.DbNull,
        actionResults,
      };
    }
    return {
      executionStatus: 'WAITING' as const,
      resumeAt: new Date(
        Math.min(
          now.getTime() + segment.waitMinutes * 60_000,
          Date.parse(checkpoint.expiresAt),
        ),
      ),
      checkpoint: {
        ...checkpoint,
        facts: segment.context,
        nextOffset: segment.nextOffset,
        virtualTime: segment.virtualTime,
      },
      actionResults,
    };
  }

  async resumeDue(
    scope?: Omit<ExecutionKey, 'triggerId'>,
    domainEvent?: boolean,
  ) {
    const due = await this.prisma.marketingAutomationMatch.findMany({
      where: {
        ...scope,
        ...(domainEvent !== undefined && { event: { domainEvent } }),
        executionStatus: 'WAITING',
        resumeAt: { lte: new Date() },
      },
      orderBy: [
        { resumeAt: 'asc' },
        { tenantId: 'asc' },
        { eventId: 'asc' },
        { triggerId: 'asc' },
      ],
      take: executionBatchSize,
      select: { tenantId: true, eventId: true, triggerId: true },
    });
    for (const key of due) await this.resumeMatch(key);
  }

  private async resumeMatch(key: ExecutionKey) {
    await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const [row] = await tx.$queryRaw<
        {
          checkpoint: ExecutionCheckpoint;
          actionResults: Prisma.JsonArray;
          actions: AutomationAction[];
          conditions: Conditions;
          domainEvent: boolean;
          subjectKey: string;
        }[]
      >`
        SELECT m."checkpoint", m."actionResults", v."actions", v."conditions",
               e."domainEvent", e."subjectKey"
        FROM "MarketingAutomationMatch" m
        JOIN "MarketingAutomationEvent" e ON (e."tenantId", e."eventId") = (m."tenantId", m."eventId")
        JOIN "MarketingAutomationVersion" v
          ON (v."tenantId", v."triggerId", v."version") = (m."tenantId", m."triggerId", m."version")
        WHERE m."tenantId" = ${key.tenantId} AND m."eventId" = ${key.eventId}
          AND m."triggerId" = ${key.triggerId} AND m."executionStatus" = 'WAITING'
          AND m."resumeAt" <= ${now}
        FOR UPDATE OF m SKIP LOCKED
      `;
      if (!row) return;
      const expired = now.getTime() >= Date.parse(row.checkpoint.expiresAt);
      const facts =
        row.domainEvent && !expired
          ? await refreshDomainFacts(
              tx,
              key.tenantId,
              row.subjectKey,
              row.checkpoint.facts,
              now,
            )
          : row.checkpoint.facts;
      const eligible =
        !row.domainEvent ||
        expired ||
        ((await this.limits.canAccessMarketing(key.tenantId, tx)) &&
          evaluateConditions(row.conditions, facts).passed);

      const data = expired
        ? {
            executionStatus: 'EXPIRED' as const,
            resumeAt: null,
            checkpoint: Prisma.DbNull,
          }
        : this.runSteps(
            row.actions,
            { ...row.checkpoint, facts },
            eligible,
            row.actionResults,
            now,
          );
      await tx.marketingAutomationMatch.update({
        where: { tenantId_eventId_triggerId: key },
        data,
      });
    });
  }

  async controlEvent(
    tenantId: string,
    eventId: string,
    action: 'resume' | 'cancel',
  ) {
    const event = await this.readEvent(tenantId, eventId);
    const scope = { tenantId, eventId: event.event.eventId };
    if (action === 'resume') {
      await this.resumeDue(scope);
    } else {
      await this.prisma.marketingAutomationMatch.updateMany({
        where: { ...scope, executionStatus: 'WAITING' },
        data: {
          executionStatus: 'CANCELLED',
          resumeAt: null,
          checkpoint: Prisma.DbNull,
        },
      });
    }
    return this.readEvent(tenantId, eventId);
  }

  async readEvent(tenantId: string, eventId: string) {
    await this.assertAccess(tenantId);
    const event = await this.prisma.marketingAutomationEvent.findUnique({
      where: { tenantId_eventId: { tenantId, eventId: eventId.toLowerCase() } },
      include: matchDetails,
    });
    if (!event || event.domainEvent)
      throw new NotFoundException('Evento sintético no encontrado.');
    return this.result(event);
  }

  private result(
    event: Prisma.MarketingAutomationEventGetPayload<{
      include: typeof matchDetails;
    }>,
  ) {
    const evaluations = event.matches.map(
      ({
        publication,
        evaluation,
        actionResults,
        executionStatus,
        resumeAt,
      }) => ({
        version: publication.version,
        actionResults,
        executionStatus,
        resumeAt,
        trigger: { id: publication.triggerId, name: publication.name },
        ...(evaluation as ReturnType<typeof evaluateConditions>),
      }),
    );
    return {
      mode: 'SIMULATED' as const,
      event: {
        eventId: event.eventId,
        type: event.type,
        customName: event.customName || null,
        subjectKey: event.subjectKey,
        schemaVersion: event.schemaVersion,
        occurredAt: event.occurredAt,
      },
      matchedTriggers: evaluations.map(({ trigger }) => trigger),
      eligibleTriggers: evaluations
        .filter(({ passed }) => passed)
        .map(({ trigger }) => trigger),
      evaluations,
      dispatch: { decision: 'DENY', reason: 'DISPATCH_DISABLED' } as const,
    };
  }
}
