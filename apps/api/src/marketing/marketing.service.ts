import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PlanLimitsService } from '../billing/plan-limits.service';
import { PrismaService } from '../prisma/prisma.service';
import { newReference } from './marketing-attribution';
import { publicWhatsAppMetadata } from '../channels/whatsapp-metadata';

export enum AttributionSource {
  Campaign = 'campaign',
  Automation = 'automation',
}
export type AttributionModel = 'DIRECT' | 'FIRST_TOUCH' | 'LAST_TOUCH';
export const dashboardDimensions = [
  'origin',
  'day',
  'channel',
  'account',
  'template',
  'segment',
  'variant',
] as const;
export type DashboardDimension = (typeof dashboardDimensions)[number];

const dimensionKeys = {
  channel: Prisma.sql`r.channel`,
  account: Prisma.sql`r."accountId"`,
  template: Prisma.sql`r."templateKey"`,
  segment: Prisma.sql`r."segmentId"`,
  variant: Prisma.sql`r.variant`,
};

type AttributedRevenue = {
  revision: number;
  currency: string;
  orders: number;
  conversions: number;
  grossCents: number;
  refundedCents: number;
  netCents: number;
};

// Payment events survive changes to the order's current payment state.
const refundAmount = Prisma.sql`LEAST(o."totalCents", COALESCE((
  SELECT max(CASE WHEN e.status = 'refunded' THEN o."totalCents" ELSE e."refundedCents" END)
  FROM "PaymentEvent" e WHERE e."orderId" = o.id AND e.status IN ('refunded', 'partially_refunded')
), 0))`;

type MarketingOverview =
  | { enabled: false; reason?: 'PLAN_REQUIRED' }
  | {
      enabled: true;
      whatsapp: { connectedSenders: number };
      dispatch: { decision: 'DENY'; reason: 'DISPATCH_DISABLED' };
    };

@Injectable()
export class MarketingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly limits: PlanLimitsService,
  ) {}

  private async attributionScope(
    tenantId: string,
    source: AttributionSource,
    id: string,
  ) {
    if (!(await this.limits.canAccessMarketing(tenantId))) {
      throw new ForbiddenException('Tu plan no incluye Marketing.');
    }
    const where = { tenantId, id };
    const origin =
      source === AttributionSource.Campaign
        ? await this.prisma.marketingCampaign.findFirst({
            where,
            select: {
              revision: true,
              status: true,
              senderId: true,
              audienceId: true,
              templateId: true,
              templateWabaId: true,
            },
          })
        : await this.prisma.marketingAutomationTrigger.findFirst({
            where,
            select: { publishedVersion: true },
          });
    if (!origin)
      throw new NotFoundException('Origen de Marketing no encontrado.');
    return 'revision' in origin
      ? {
          campaignId: id,
          triggerId: null,
          active: origin.status === 'DRAFT' ? origin.revision : null,
          campaign: origin,
        }
      : {
          campaignId: null,
          triggerId: id,
          active: origin.publishedVersion,
          campaign: null,
        };
  }

  async issueReference(
    tenantId: string,
    issuedBy: string,
    source: AttributionSource,
    id: string,
    revision: number,
    variant?: 'A' | 'B',
  ) {
    const { active, campaignId, triggerId, campaign } =
      await this.attributionScope(tenantId, source, id);
    if (active !== revision || revision < 1) {
      throw new NotFoundException(
        'La revisión o versión solicitada no está disponible.',
      );
    }
    const sender =
      campaign?.senderId &&
      (await this.prisma.channel.findFirst({
        where: { tenantId, id: campaign.senderId, type: 'WHATSAPP' },
        select: { type: true, metadata: true },
      }));
    const audience =
      campaign?.audienceId &&
      (await this.prisma.marketingAudience.findFirst({
        where: { tenantId, id: campaign.audienceId },
        select: { id: true },
      }));
    const accountId = sender
      ? publicWhatsAppMetadata(sender.metadata)?.wabaId
      : undefined;
    const templateKey =
      accountId && accountId === campaign?.templateWabaId && campaign.templateId
        ? accountId + '/' + campaign.templateId
        : null;
    const { token, tokenHash, createdAt, expiresAt } = newReference();
    await this.prisma.marketingReference.create({
      data: {
        tenantId,
        campaignId,
        triggerId,
        revision,
        issuedBy,
        channel: sender ? sender.type : null,
        accountId,
        templateKey,
        segmentId: audience ? audience.id : null,
        variant,
        tokenHash,
        createdAt,
        expiresAt,
      },
    });
    return { token, expiresAt, revision };
  }

  async attribution(
    tenantId: string,
    source: AttributionSource,
    id: string,
    model: AttributionModel = 'DIRECT',
    windowDays = 7,
  ) {
    const scope = await this.attributionScope(tenantId, source, id);
    const items = await this.revenue(tenantId, model, windowDays, { scope });
    return model === 'DIRECT' ? { model, items } : { model, windowDays, items };
  }

  async dashboard(
    tenantId: string,
    model: AttributionModel = 'DIRECT',
    windowDays = 7,
    days = 30,
    dimension: DashboardDimension = 'origin',
  ) {
    if (!(await this.limits.canAccessMarketing(tenantId))) {
      throw new ForbiddenException('Tu plan no incluye Marketing.');
    }
    const until = new Date();
    const since = new Date(until);
    since.setUTCHours(0, 0, 0, 0);
    since.setUTCDate(since.getUTCDate() - days + 1);
    const period = { gte: since, lt: until };
    const [rows, campaigns, matches] = await Promise.all([
      this.revenue(tenantId, model, windowDays, { since, until, dimension }),
      this.prisma.marketingCampaignSimulation.groupBy({
        by: ['status'],
        where: { tenantId, executedAt: period },
        _count: { _all: true },
      }),
      this.prisma.marketingAutomationMatch.count({
        where: {
          tenantId,
          event: { occurredAt: period },
          evaluation: { path: ['passed'], equals: true },
        },
      }),
    ]);
    return {
      model,
      windowDays,
      since,
      until,
      dimension,
      simulations: {
        completed:
          campaigns.find((row) => row.status === 'COMPLETED')?._count._all ?? 0,
        blocked:
          campaigns.find((row) => row.status === 'BLOCKED')?._count._all ?? 0,
        matches,
      },
      totals: rows.filter((row) => row.total),
      items: rows.filter((row) => !row.total),
    };
  }

  async comparison(
    tenantId: string,
    model: AttributionModel = 'DIRECT',
    windowDays = 7,
    days = 30,
  ) {
    if (!(await this.limits.canAccessMarketing(tenantId))) {
      throw new ForbiddenException('Tu plan no incluye Marketing.');
    }
    const until = new Date();
    until.setUTCHours(0, 0, 0, 0);
    const since = new Date(until.getTime() - days * 86400000);
    const previousSince = new Date(since.getTime() - days * 86400000);
    const totals = async (start: Date, end: Date) => {
      const rows = await this.revenue(tenantId, model, windowDays, {
        since: start,
        until: end,
        dimension: 'day',
      });
      return rows.filter((row) => row.total);
    };
    const [current, previous] = await Promise.all([
      totals(since, until),
      totals(previousSince, since),
    ]);
    return { since, previousSince, until, current, previous };
  }

  private async revenue(
    tenantId: string,
    model: AttributionModel,
    windowDays: number,
    options: {
      scope?: { campaignId: string | null; triggerId: string | null };
      since?: Date;
      until?: Date;
      dimension?: DashboardDimension;
    },
  ) {
    const { scope, since, until, dimension } = options;
    const origin = scope
      ? Prisma.sql`(r."campaignId" = ${scope.campaignId} OR r."triggerId" = ${scope.triggerId})`
      : Prisma.sql`TRUE`;
    const period =
      since && until
        ? Prisma.sql`AND o."createdAt" >= ${since} AND o."createdAt" < ${until}`
        : Prisma.empty;
    const direct = model === 'DIRECT';
    const links = direct
      ? Prisma.sql`"MarketingOrderAttribution"`
      : Prisma.sql`"MarketingOrderContact"`;
    const rank = direct
      ? Prisma.sql`1`
      : Prisma.sql`row_number() OVER (
      PARTITION BY o.id ORDER BY c."observedAt" ${model === 'FIRST_TOUCH' ? Prisma.sql`ASC` : Prisma.sql`DESC`}, c."referenceId"
    )`;
    const eligible = direct
      ? Prisma.empty
      : Prisma.sql`
      AND c."observedAt" >= o."createdAt" - make_interval(days => ${windowDays}::int)
      AND c."observedAt" <= o."createdAt"`;
    const breakdown =
      dimension && dimension !== 'origin' && dimension !== 'day'
        ? dimensionKeys[dimension]
        : Prisma.sql`NULL::text`;
    const detail =
      dimension === 'day'
        ? Prisma.sql`day`
        : dimension === 'origin'
          ? Prisma.sql`"campaignId", "triggerId", revision`
          : Prisma.sql`"dimensionKey"`;
    const grouping = dimension
      ? Prisma.sql`GROUP BY GROUPING SETS ((currency), (currency, ${detail}))`
      : Prisma.sql`GROUP BY revision, currency`;
    const fields = dimension
      ? Prisma.sql`GROUPING(${dimension === 'origin' ? Prisma.sql`revision` : detail}) = 1 AS total, ${detail},`
      : Prisma.sql`revision,`;
    const assists = direct
      ? Prisma.empty
      : Prisma.sql`
      count(DISTINCT id) FILTER (WHERE paid AND NOT primary_credit)::int AS "assistedConversions",`;
    const rows = await this.prisma.$queryRaw<
      (AttributedRevenue & {
        total?: boolean;
        campaignId?: string;
        triggerId?: string;
        day?: string;
        dimensionKey?: string | null;
        assistedConversions?: number;
      })[]
    >`
      WITH candidates AS (
        SELECT c."orderId"
        FROM "MarketingReference" r
        JOIN ${links} c ON (c."tenantId", c."referenceId") = (r."tenantId", r.id)
        WHERE r."tenantId" = ${tenantId} AND ${origin}
      ), ranked AS (
        SELECT o.id, o.currency, o."totalCents", o."createdAt"::date::text AS day,
          r.revision, r."campaignId", r."triggerId", ${breakdown} AS "dimensionKey",
          o.status IN ('PAID', 'FULFILLING', 'SHIPPED', 'COMPLETED') AS paid,
          ${rank} AS position
        FROM ${links} c
        JOIN "Order" o ON (o."tenantId", o.id) = (c."tenantId", c."orderId")
        JOIN "MarketingReference" r ON (r."tenantId", r.id) = (c."tenantId", c."referenceId")
        WHERE c."tenantId" = ${tenantId}
          ${scope ? Prisma.sql`AND o.id IN (SELECT "orderId" FROM candidates)` : Prisma.empty}
          AND o.status <> 'CANCELLED' ${period} ${eligible}
      ), per_order AS (
        SELECT id, revision, "campaignId", "triggerId", day, currency, paid, "totalCents", "dimensionKey",
          bool_or(position = 1) AS primary_credit
        FROM ranked r WHERE ${origin}
        GROUP BY id, revision, "campaignId", "triggerId", day, currency, paid, "totalCents", "dimensionKey"
      )
      SELECT ${fields} currency, count(*) FILTER (WHERE primary_credit)::int AS orders,
        count(*) FILTER (WHERE paid AND primary_credit)::int AS conversions,
        ${assists}
        coalesce(sum("totalCents") FILTER (WHERE paid AND primary_credit), 0)::float8 AS "grossCents",
        coalesce(sum(refund) FILTER (WHERE paid AND primary_credit), 0)::float8 AS "refundedCents",
        coalesce(sum("totalCents" - refund) FILTER (WHERE paid AND primary_credit), 0)::float8 AS "netCents"
      FROM (SELECT o.*, ${refundAmount} AS refund FROM per_order o) p
      ${grouping}
      HAVING bool_or(primary_credit OR paid)
      ORDER BY ${
        dimension === 'day'
          ? Prisma.sql`day DESC`
          : !dimension || dimension === 'origin'
            ? Prisma.sql`revision DESC`
            : Prisma.sql`"dimensionKey" ASC`
      }, currency
    `;
    if (dimension === 'segment') {
      const segments = await this.prisma.marketingAudience.findMany({
        where: {
          tenantId,
          id: {
            in: rows.flatMap((row) =>
              row.dimensionKey ? [row.dimensionKey] : [],
            ),
          },
        },
        select: { id: true, name: true },
      });
      const names = new Map(
        segments.map((segment) => [segment.id, segment.name]),
      );
      return rows.map((row) => ({
        ...row,
        name: row.dimensionKey ? names.get(row.dimensionKey) : undefined,
      }));
    }
    if (dimension !== 'origin') return rows;
    const campaigns = await this.prisma.marketingCampaign.findMany({
      where: {
        tenantId,
        id: {
          in: rows.flatMap((row) => (row.campaignId ? [row.campaignId] : [])),
        },
      },
      select: { id: true, name: true },
    });
    const versions = await this.prisma.marketingAutomationVersion.findMany({
      where: {
        tenantId,
        triggerId: {
          in: rows.flatMap((row) => (row.triggerId ? [row.triggerId] : [])),
        },
      },
      select: { triggerId: true, version: true, name: true },
    });
    const names = new Map(campaigns.map((row) => [row.id, row.name]));
    const publications = new Map(
      versions.map((row) => [row.triggerId + ':' + row.version, row.name]),
    );
    return rows.map((row) => ({
      ...row,
      name: row.campaignId
        ? names.get(row.campaignId)
        : publications.get(row.triggerId + ':' + row.revision),
    }));
  }

  async messageMetrics(tenantId: string, channelId: string) {
    if (!(await this.limits.canAccessMarketing(tenantId))) {
      throw new ForbiddenException('Tu plan no incluye Marketing.');
    }
    const channel = await this.prisma.channel.findFirst({
      where: { id: channelId, tenantId, type: 'WHATSAPP' },
      select: { id: true },
    });
    if (!channel)
      throw new NotFoundException('Emisor de WhatsApp no encontrado.');

    const until = new Date();
    const since = new Date(until.getTime() - 30 * 86400000);
    const [metrics] = await this.prisma.$queryRaw<
      {
        accepted: number;
        sent: number;
        delivered: number;
        read: number;
        failed: number;
        withoutReceipt: number;
        replies: number;
        replied: number;
        repliedDelivered: number;
        buttonReplies: number;
        buttonMessages: number;
        buttonDelivered: number;
      }[]
    >`
      WITH messages AS (
        SELECT m."externalId", min(m."conversationId") AS conversation,
          min(m."createdAt") AS created, count(DISTINCT m."conversationId") AS threads
        FROM "Conversation" c
        JOIN "Message" m ON m."conversationId" = c.id
        WHERE c."tenantId" = ${tenantId} AND c."channelId" = ${channelId}
          AND m.direction = 'OUTBOUND' AND btrim(m."externalId") <> ''
          AND m."createdAt" >= ${since} AND m."createdAt" < ${until}
        GROUP BY m."externalId"
      ), interactions AS (
        SELECT m."externalId", count(*) AS replies
        FROM messages m
        JOIN "Message" i ON i."conversationId" = m.conversation
          AND i."createdAt" >= m.created AND i."createdAt" < ${until}
        WHERE m.threads = 1 AND i.direction = 'INBOUND' AND i."authorType" = 'BUYER'
          AND i."inboundKey" IS NOT NULL
          AND i.metadata #>> '{whatsappReply,externalId}' = m."externalId"
          AND jsonb_typeof(i.metadata #> '{whatsappReply,receivedAt}') = 'number'
          AND i.metadata #> '{whatsappReply,receivedAt}'
            >= to_jsonb(floor(extract(epoch FROM m.created)) * 1000)
        GROUP BY m."externalId"
      ), buttons AS (
        SELECT b."parentId", count(*) AS replies
        FROM "WhatsAppButtonInteraction" b
        WHERE b."channelId" = ${channelId} AND b."occurredAt" >= ${since} AND b."occurredAt" < ${until}
        GROUP BY b."parentId"
      )
      SELECT count(*)::int AS accepted,
        count(*) FILTER (WHERE r.rank IN (0, 2, 3))::int AS sent,
        count(*) FILTER (WHERE r.rank IN (2, 3))::int AS delivered,
        count(*) FILTER (WHERE r.rank = 3)::int AS read,
        count(*) FILTER (WHERE r.rank = 1)::int AS failed,
        count(*) FILTER (WHERE r.rank IS NULL)::int AS "withoutReceipt",
        coalesce(sum(i.replies), 0)::int AS replies,
        count(i.replies)::int AS replied,
        count(i.replies) FILTER (WHERE r.rank IN (2, 3))::int AS "repliedDelivered",
        coalesce(sum(b.replies), 0)::int AS "buttonReplies",
        count(b.replies)::int AS "buttonMessages",
        count(b.replies) FILTER (WHERE r.rank IN (2, 3))::int AS "buttonDelivered"
      FROM messages m
      LEFT JOIN "WhatsAppDeliveryReceipt" r ON r."channelId" = ${channelId}
        AND r."externalId" = m."externalId"
      LEFT JOIN interactions i ON i."externalId" = m."externalId"
      LEFT JOIN buttons b ON b."parentId" = m."externalId" AND m.threads = 1
    `;
    return {
      since,
      until,
      ...metrics,
      deliveryRate: metrics.accepted
        ? metrics.delivered / metrics.accepted
        : null,
      readRate: metrics.delivered ? metrics.read / metrics.delivered : null,
      buttonRate: metrics.delivered
        ? metrics.buttonDelivered / metrics.delivered
        : null,
      responseRate: metrics.delivered
        ? metrics.repliedDelivered / metrics.delivered
        : null,
    };
  }

  async overview(tenantId: string): Promise<MarketingOverview> {
    if (!(await this.limits.canAccessMarketing(tenantId))) {
      return { enabled: false, reason: 'PLAN_REQUIRED' };
    }

    const connectedSenders = await this.prisma.channel.count({
      where: {
        tenantId,
        type: 'WHATSAPP',
        healthStatus: 'CONNECTED',
        externalId: { not: null },
      },
    });
    return {
      enabled: true,
      whatsapp: { connectedSenders },
      dispatch: { decision: 'DENY', reason: 'DISPATCH_DISABLED' },
    };
  }
}
