import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SalesSearchService } from './sales-search.service';
import { salesDebounceMs } from './sales-debounce';

type RuntimeLatency = { samples: number; p50Ms: number | null; p95Ms: number | null; p99Ms: number | null };
type ChannelDelivery = RuntimeLatency & {
  channel: 'WHATSAPP' | 'INSTAGRAM';
  accepted: number;
  unconfirmed: number;
  unavailable: number;
};
type EligibleBacklog = { conversations: number; messages: number; oldestLatestPendingAt: Date | null };
type PromptDelivery = RuntimeLatency & {
  promptVersion: number;
  channel: 'WHATSAPP' | 'INSTAGRAM';
  accepted: number;
  unconfirmed: number;
  unavailable: number;
};
type PromptRuntime = RuntimeLatency & { promptVersion: number; turns: number };
type PromptWhatsAppReceipts = {
  promptVersion: number;
  accepted: number;
  delivered: number;
  read: number;
  failed: number;
  withoutReceipt: number;
};

@Injectable()
export class SalesEngineOpsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly search: SalesSearchService,
    private readonly config: ConfigService,
  ) {}
  backfill(tenantId: string, type: 'product' | 'faq', after?: string) {
    return this.search.backfill(tenantId, type, after);
  }
  async diagnose(tenantId: string, conversationId: string) {
    const conversation = await this.prisma.conversation.findFirst({
      where: { tenantId, id: conversationId },
      select: { id: true, agentEnabled: true, salesState: true },
    });
    if (!conversation)
      throw new NotFoundException('Conversación no encontrada.');
    const turns = await this.prisma.salesEngineTurn.findMany({
      where: { tenantId, conversationId },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: {
        id: true,
        status: true,
        trace: true,
        createdAt: true,
        updatedAt: true,
      },
    });
    return { conversation, turns };
  }
  async metrics(tenantId: string) {
    const asOf = new Date();
    const since = new Date(asOf.getTime() - 7 * 86_400_000);
    const sinceUtc = since.toISOString();
    const asOfUtc = asOf.toISOString();
    const debounceMs = salesDebounceMs(this.config);
    const [outcomes, failedIndexJobs, pendingMessages, [eligible], [agentRuntimeLatency], channelDelivery, promptRuntime, promptDelivery, promptWhatsAppReceipts] = await Promise.all([
      this.prisma.salesEngineTurn.groupBy({
        by: ['status'],
        where: { tenantId, createdAt: { gte: since } },
        _count: { _all: true },
      }),
      this.prisma.salesSearchJob.count({
        where: { tenantId, attempts: { gte: 5 } },
      }),
      this.prisma.message.count({
        where: { enginePending: true, conversation: { tenantId } },
      }),
      this.prisma.$queryRaw<EligibleBacklog[]>`
        SELECT count(*)::integer AS conversations,
               coalesce(sum(pending), 0)::integer AS messages,
               min(latest_pending_at) AS "oldestLatestPendingAt"
        FROM (
          SELECT count(*) AS pending, max(m."createdAt") AS latest_pending_at
          FROM "Conversation" c
          JOIN "Tenant" t ON t.id = c."tenantId"
          JOIN "Message" m ON m."conversationId" = c.id
          WHERE c."tenantId" = ${tenantId} AND t."suspendedAt" IS NULL AND m."enginePending"
          GROUP BY c.id
          ${debounceMs > 0 ? Prisma.sql`HAVING max(m."createdAt") <= ${new Date(asOf.getTime() - debounceMs).toISOString()}::timestamp` : Prisma.empty}
        ) eligible
      `,
      this.prisma.$queryRaw<RuntimeLatency[]>`
        SELECT count(*)::integer AS samples,
               percentile_disc(0.50) WITHIN GROUP (ORDER BY latency_ms)::float8 AS "p50Ms",
               percentile_disc(0.95) WITHIN GROUP (ORDER BY latency_ms)::float8 AS "p95Ms",
               percentile_disc(0.99) WITHIN GROUP (ORDER BY latency_ms)::float8 AS "p99Ms"
        FROM (
          SELECT CASE WHEN jsonb_typeof(trace->'latencyMs') = 'number'
            THEN (trace->>'latencyMs')::numeric END AS latency_ms
          FROM "SalesEngineTurn"
          WHERE "tenantId" = ${tenantId} AND "createdAt" BETWEEN ${sinceUtc}::timestamp AND ${asOfUtc}::timestamp
        ) runtime_samples
        WHERE latency_ms >= 0
      `,
      this.prisma.$queryRaw<ChannelDelivery[]>`
        WITH observations AS (
          SELECT trace->'channelDelivery'->>'channel' AS channel,
                 trace->'channelDelivery'->>'outcome' AS outcome,
                 CASE WHEN jsonb_typeof(trace->'channelDelivery'->'latencyMs') = 'number'
                   THEN (trace->'channelDelivery'->>'latencyMs')::numeric END AS latency_ms
          FROM "SalesEngineTurn"
          WHERE "tenantId" = ${tenantId} AND "createdAt" BETWEEN ${sinceUtc}::timestamp AND ${asOfUtc}::timestamp
        )
        SELECT channel,
               (count(*) FILTER (WHERE outcome = 'ACCEPTED'))::integer AS accepted,
               (count(*) FILTER (WHERE outcome = 'UNCONFIRMED'))::integer AS unconfirmed,
               (count(*) FILTER (WHERE outcome = 'UNAVAILABLE'))::integer AS unavailable,
               count(dispatch_ms)::integer AS samples,
               percentile_disc(0.50) WITHIN GROUP (ORDER BY dispatch_ms)::float8 AS "p50Ms",
               percentile_disc(0.95) WITHIN GROUP (ORDER BY dispatch_ms)::float8 AS "p95Ms",
               percentile_disc(0.99) WITHIN GROUP (ORDER BY dispatch_ms)::float8 AS "p99Ms"
        FROM (
          SELECT channel, outcome,
                 CASE WHEN outcome <> 'UNAVAILABLE' AND latency_ms >= 0 THEN latency_ms END AS dispatch_ms
          FROM observations
          WHERE channel IN ('WHATSAPP', 'INSTAGRAM') AND outcome IN ('ACCEPTED', 'UNCONFIRMED', 'UNAVAILABLE')
        ) measured
        GROUP BY channel
        ORDER BY channel
      `,
      this.prisma.$queryRaw<PromptRuntime[]>`
        WITH observations AS (
          SELECT CASE WHEN jsonb_typeof(trace->'prompt'->'version') = 'number'
            THEN (trace->'prompt'->>'version')::numeric END AS version,
            CASE WHEN jsonb_typeof(trace->'latencyMs') = 'number'
            THEN (trace->>'latencyMs')::numeric END AS latency
          FROM "SalesEngineTurn"
          WHERE "tenantId" = ${tenantId} AND "createdAt" BETWEEN ${sinceUtc}::timestamp AND ${asOfUtc}::timestamp
            AND trace->'prompt'->>'id' = 'sales_reply.core'
        )
        SELECT version::integer AS "promptVersion", count(*)::integer AS turns,
          count(latency) FILTER (WHERE latency >= 0)::integer AS samples,
          percentile_disc(0.50) WITHIN GROUP (ORDER BY latency) FILTER (WHERE latency >= 0)::float8 AS "p50Ms",
          percentile_disc(0.95) WITHIN GROUP (ORDER BY latency) FILTER (WHERE latency >= 0)::float8 AS "p95Ms",
          percentile_disc(0.99) WITHIN GROUP (ORDER BY latency) FILTER (WHERE latency >= 0)::float8 AS "p99Ms"
        FROM observations WHERE version BETWEEN 1 AND 2147483647 AND version = trunc(version)
        GROUP BY version ORDER BY version
      `,
      this.prisma.$queryRaw<PromptDelivery[]>`
        WITH observations AS (
          SELECT CASE WHEN jsonb_typeof(trace->'prompt'->'version') = 'number'
            THEN (trace->'prompt'->>'version')::numeric END AS version,
            trace->'channelDelivery'->>'channel' AS channel,
            trace->'channelDelivery'->>'outcome' AS outcome,
            CASE WHEN jsonb_typeof(trace->'channelDelivery'->'latencyMs') = 'number'
              THEN (trace->'channelDelivery'->>'latencyMs')::numeric END AS latency
          FROM "SalesEngineTurn"
          WHERE "tenantId" = ${tenantId} AND "createdAt" BETWEEN ${sinceUtc}::timestamp AND ${asOfUtc}::timestamp
            AND trace->'prompt'->>'id' = 'sales_reply.core'
        )
        SELECT version::integer AS "promptVersion", channel,
          (count(*) FILTER (WHERE outcome = 'ACCEPTED'))::integer AS accepted,
          (count(*) FILTER (WHERE outcome = 'UNCONFIRMED'))::integer AS unconfirmed,
          (count(*) FILTER (WHERE outcome = 'UNAVAILABLE'))::integer AS unavailable,
          count(dispatch_ms)::integer AS samples,
          percentile_disc(0.50) WITHIN GROUP (ORDER BY dispatch_ms)::float8 AS "p50Ms",
          percentile_disc(0.95) WITHIN GROUP (ORDER BY dispatch_ms)::float8 AS "p95Ms",
          percentile_disc(0.99) WITHIN GROUP (ORDER BY dispatch_ms)::float8 AS "p99Ms"
        FROM (
          SELECT version, channel, outcome,
            CASE WHEN outcome <> 'UNAVAILABLE' AND latency >= 0 THEN latency END AS dispatch_ms
          FROM observations
          WHERE version BETWEEN 1 AND 2147483647 AND version = trunc(version)
            AND channel IN ('WHATSAPP', 'INSTAGRAM')
            AND outcome IN ('ACCEPTED', 'UNCONFIRMED', 'UNAVAILABLE')
        ) measured
        GROUP BY version, channel ORDER BY version, channel
      `,
      this.prisma.$queryRaw<PromptWhatsAppReceipts[]>`
        WITH accepted_turns AS (
          SELECT id, "conversationId",
            CASE WHEN jsonb_typeof(trace->'prompt'->'version') = 'number'
              THEN (trace->'prompt'->>'version')::numeric END AS version
          FROM "SalesEngineTurn"
          WHERE "tenantId" = ${tenantId}
            AND "createdAt" BETWEEN ${sinceUtc}::timestamp AND ${asOfUtc}::timestamp
            AND status = 'SENT' AND trace->'prompt'->>'id' = 'sales_reply.core'
            AND trace->'channelDelivery'->>'channel' = 'WHATSAPP'
            AND trace->'channelDelivery'->>'outcome' = 'ACCEPTED'
        )
        SELECT t.version::integer AS "promptVersion", count(*)::integer AS accepted,
          count(*) FILTER (WHERE r.rank = 2)::integer AS delivered,
          count(*) FILTER (WHERE r.rank = 3)::integer AS read,
          count(*) FILTER (WHERE r.rank = 1)::integer AS failed,
          count(*) FILTER (WHERE r.rank IS NULL OR r.rank = 0)::integer AS "withoutReceipt"
        FROM accepted_turns t
        JOIN "Conversation" c ON c.id = t."conversationId" AND c."tenantId" = ${tenantId}
        JOIN "Channel" ch ON ch.id = c."channelId" AND ch."tenantId" = ${tenantId}
        LEFT JOIN LATERAL (
          SELECT m."externalId" FROM "Message" m
          WHERE m."conversationId" = c.id AND m.direction = 'OUTBOUND' AND m."authorType" = 'SALES_AGENT'
            AND m.metadata->>'engineTurnId' = t.id
          ORDER BY m."createdAt", m.id LIMIT 1
        ) m ON true
        LEFT JOIN "WhatsAppDeliveryReceipt" r ON r."channelId" = ch.id AND r."externalId" = m."externalId"
        WHERE ch.type = 'WHATSAPP' AND t.version BETWEEN 1 AND 2147483647 AND t.version = trunc(t.version)
        GROUP BY t.version ORDER BY t.version
      `,
    ]);
    return {
      since, outcomes, failedIndexJobs, pendingMessages, asOf,
      eligibleBacklog: {
        conversations: eligible.conversations,
        messages: eligible.messages,
        oldestWaitMs: eligible.oldestLatestPendingAt
          ? Math.max(0, asOf.getTime() - eligible.oldestLatestPendingAt.getTime() - debounceMs)
          : null,
      },
      agentRuntimeLatency,
      channelDelivery,
      promptRuntime,
      promptDelivery,
      promptWhatsAppReceipts,
    };
  }
}
