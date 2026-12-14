import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

const DAY_MS = 86_400_000;
const LIMA_OFFSET_MS = 5 * 3_600_000;

type DailyMetrics = {
  date: string;
  conversations: number;
  inboundMessages: number;
  agentMessages: number;
  ordersCreated: number;
  paidOrders: number;
  revenueCents: number;
};

const emptyTotals = {
  conversations: 0,
  inboundMessages: 0,
  agentMessages: 0,
  ordersCreated: 0,
  paidOrders: 0,
  revenueCents: 0,
};

function sumDays(days: DailyMetrics[]) {
  return days.reduce((total, day) => ({
    conversations: total.conversations + day.conversations,
    inboundMessages: total.inboundMessages + day.inboundMessages,
    agentMessages: total.agentMessages + day.agentMessages,
    ordersCreated: total.ordersCreated + day.ordersCreated,
    paidOrders: total.paidOrders + day.paidOrders,
    revenueCents: total.revenueCents + day.revenueCents,
  }), emptyTotals);
}

@Injectable()
export class MetricsService {
  constructor(private readonly prisma: PrismaService) {}

  async summary(tenantId: string, days = 7) {
    const safeDays = Math.min(90, Math.max(1, Math.floor(days)));
    const to = new Date();
    const today = Math.floor((to.getTime() - LIMA_OFFSET_MS) / DAY_MS) * DAY_MS + LIMA_OFFSET_MS;
    const from = new Date(today - (safeDays - 1) * DAY_MS);
    const previousFrom = new Date(from.getTime() - safeDays * DAY_MS);
    const previousTo = new Date(to.getTime() - safeDays * DAY_MS);

    const paidStatuses = Prisma.sql`'PAID', 'FULFILLING', 'SHIPPED', 'COMPLETED'`;
    const inPeriod = Prisma.sql`
      "createdAt" >= ${previousFrom.toISOString()}::timestamp
      AND "createdAt" <= ${to.toISOString()}::timestamp
      AND ("createdAt" <= ${previousTo.toISOString()}::timestamp OR "createdAt" >= ${from.toISOString()}::timestamp)
    `;

    const [rows, unattendedOpen, tenant, [ago]] = await Promise.all([
      this.prisma.$queryRaw<DailyMetrics[]>`
        WITH conversations AS NOT MATERIALIZED (
          SELECT id, "createdAt" FROM "Conversation" WHERE "tenantId" = ${tenantId}
        ),
        new_conversations AS (
          SELECT ("createdAt" - interval '5 hours')::date AS day, count(*)::integer AS count
          FROM conversations WHERE ${inPeriod} GROUP BY 1
        ),
        messages AS (
          SELECT (m."createdAt" - interval '5 hours')::date AS day,
            count(*) FILTER (WHERE m.direction = 'INBOUND')::integer AS inbound,
            count(*) FILTER (WHERE m."authorType" = 'SALES_AGENT')::integer AS agent
          FROM (SELECT "conversationId", direction, "authorType", "createdAt" FROM "Message" WHERE ${inPeriod}) m
          JOIN conversations c ON c.id = m."conversationId"
          GROUP BY 1
        ),
        orders AS (
          SELECT ("createdAt" - interval '5 hours')::date AS day,
            count(*)::integer AS created,
            count(*) FILTER (WHERE status IN (${paidStatuses}))::integer AS paid,
            sum("totalCents") FILTER (
              WHERE status IN (${paidStatuses})
              AND currency = (SELECT currency FROM "Tenant" WHERE id = ${tenantId})
            ) AS revenue
          FROM "Order"
          WHERE "tenantId" = ${tenantId} AND ${inPeriod}
          GROUP BY 1
        )
        SELECT to_char(days.day, 'YYYY-MM-DD') AS date,
          coalesce(c.count, 0) AS conversations,
          coalesce(m.inbound, 0) AS "inboundMessages",
          coalesce(m.agent, 0) AS "agentMessages",
          coalesce(o.created, 0) AS "ordersCreated",
          coalesce(o.paid, 0) AS "paidOrders",
          coalesce(o.revenue, 0)::double precision AS "revenueCents"
        FROM generate_series(
          (${previousFrom.toISOString()}::timestamp - interval '5 hours')::date::timestamp,
          (${to.toISOString()}::timestamp - interval '5 hours')::date::timestamp,
          interval '1 day'
        ) AS days(day)
        LEFT JOIN new_conversations c ON c.day = days.day
        LEFT JOIN messages m ON m.day = days.day
        LEFT JOIN orders o ON o.day = days.day
        ORDER BY days.day
      `,
      this.prisma.conversation.count({
        where: { tenantId, markedUnattended: true, status: { not: 'CLOSED' } },
      }),
      this.prisma.tenant.findUniqueOrThrow({
        where: { id: tenantId },
        select: { currency: true },
      }),
      this.prisma.$queryRaw<{ ordersCreated: number; paidOrders: number; revenueCents: number }[]>`
        SELECT count(*)::integer AS "ordersCreated",
          count(*) FILTER (WHERE status IN (${paidStatuses}))::integer AS "paidOrders",
          coalesce(sum("totalCents") FILTER (
            WHERE status IN (${paidStatuses})
              AND currency = (SELECT currency FROM "Tenant" WHERE id = ${tenantId})
          ), 0)::double precision AS "revenueCents"
        FROM "Order"
        WHERE "tenantId" = ${tenantId}
          AND "createdAt" >= ${from.toISOString()}::timestamp
          AND "createdAt" <= ${to.toISOString()}::timestamp
          AND status <> 'DRAFT'
          AND starts_with("checkoutKey", concat('chat:', "tenantId", ':', "conversationId", ':'))
          AND "conversationId" IS NOT NULL
      `,
    ]);

    const daily = rows.slice(safeDays);
    const total = sumDays(daily);
    return {
      periodDays: safeDays,
      from: from.toISOString(),
      to: to.toISOString(),
      currency: tenant.currency,
      ago,
      ...total,
      conversionRate: total.conversations === 0
        ? 0
        : Math.round((total.paidOrders / total.conversations) * 1000) / 10,
      unattendedOpen,
      daily,
      previous: {
        from: previousFrom.toISOString(),
        to: previousTo.toISOString(),
        ...sumDays(rows.slice(0, safeDays)),
      },
    };
  }
}
