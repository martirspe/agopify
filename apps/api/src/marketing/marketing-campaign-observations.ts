import type {
  MarketingExperimentGroup,
  MarketingExperimentMetric,
} from '@prisma/client';
import { MarketingPurchaseSegment, Prisma } from '@prisma/client';
import { refundAmount } from './marketing-attribution';

type TimingBand = {
  hour: number;
  sampleSize: number;
  days: number;
  outcomes: number;
  secondaryOutcomes: number;
  coveredReferences: number;
  netCents: number;
  currency: string | null;
  mixedCurrencies: boolean;
};

export type ExperimentObservationWindow = {
  revision: number;
  startsAt: Date;
  endsAt: Date;
};

type ObservationRow = {
  group: MarketingExperimentGroup | null;
  segment: MarketingPurchaseSegment | 'unknown' | null;
  assigned: number;
  exposed: number;
  attributable: number;
  replies: number;
  buttonInteractions: number;
  conversions: number;
  revenue: { currency: string; netCents: number }[];
  timingBands: TimingBand[];
  timeZone: string;
};

// Reporting floor for descriptive comparisons. No significance test is implied.
const descriptiveMinimum = 30;
const timingBandHours = 4;
const timingFollowUpHours = 24;
const timingMinimumDays = 2;
const timingMinimumOutcomes = 5;

function outcomeExpression(metric: MarketingExperimentMetric | null) {
  if (metric === 'REPLIES') return Prisma.sql`e."repliedInFollowUp"`;
  if (metric === 'BUTTON_INTERACTIONS')
    return Prisma.sql`e."clickedInFollowUp"`;
  return Prisma.sql`p."recipientKey" IS NOT NULL`;
}

function compareVariants(
  rows: ObservationRow[],
  primary: MarketingExperimentMetric,
  secondary: MarketingExperimentMetric | null,
) {
  const a = rows.find((row) => row.group === 'A')?.timingBands ?? [];
  const b = rows.find((row) => row.group === 'B')?.timingBands ?? [];
  const comparisons = [];
  for (const left of a) {
    const right = b.find((band) => band.hour === left.hour);
    if (!right) continue;
    const pair = [left, right];
    if (
      pair.some(
        (band) =>
          band.sampleSize < descriptiveMinimum || band.days < timingMinimumDays,
      )
    )
      continue;
    if (secondary === 'CONVERSIONS' || secondary === 'NET_REVENUE') {
      if (pair.some((band) => band.coveredReferences !== band.sampleSize))
        continue;
    }
    const monetary = primary === 'NET_REVENUE' || secondary === 'NET_REVENUE';
    if (
      monetary &&
      (pair.some((band) => band.mixedCurrencies) ||
        (left.currency && right.currency && left.currency !== right.currency))
    )
      continue;
    const scores = (band: TimingBand) => ({
      sampleSize: band.sampleSize,
      primary:
        (primary === 'NET_REVENUE' ? band.netCents : band.outcomes) /
        band.sampleSize,
      secondary: secondary
        ? (secondary === 'NET_REVENUE'
            ? band.netCents
            : band.secondaryOutcomes) / band.sampleSize
        : null,
    });
    const A = scores(left);
    const B = scores(right);
    if (A.primary === B.primary) continue;
    const preferA = A.primary > B.primary;
    const leader = preferA ? left : right;
    if (leader.outcomes < timingMinimumOutcomes) continue;
    const conflict =
      A.secondary !== null &&
      B.secondary !== null &&
      (preferA ? A.secondary < B.secondary : B.secondary < A.secondary);
    comparisons.push({
      startHour: left.hour,
      endHour: left.hour + timingBandHours,
      currency: monetary ? (left.currency ?? right.currency) : null,
      A,
      B,
      suggestedVariant: conflict
        ? null
        : preferA
          ? ('A' as const)
          : ('B' as const),
    });
  }
  return comparisons;
}

function timingRecommendation(
  bands: TimingBand[],
  windowClosed: boolean,
  metric: MarketingExperimentMetric,
) {
  const eligible = bands.filter(
    (band) =>
      band.sampleSize >= descriptiveMinimum && band.days >= timingMinimumDays,
  );
  if (!windowClosed) return { status: 'WINDOW_OPEN' } as const;
  if (eligible.length < 2) return { status: 'INSUFFICIENT_SAMPLE' } as const;

  const revenue = metric === 'NET_REVENUE';
  const currencies = new Set(
    eligible.flatMap(({ currency }) => (currency ? [currency] : [])),
  );
  if (
    revenue &&
    (currencies.size > 1 || eligible.some((band) => band.mixedCurrencies))
  ) {
    return { status: 'MIXED_CURRENCIES' } as const;
  }
  const score = (band: TimingBand) =>
    (revenue ? band.netCents : band.outcomes) / band.sampleSize;
  eligible.sort((left, right) => score(right) - score(left));
  const [best, runnerUp] = eligible;
  if (
    best.outcomes < timingMinimumOutcomes ||
    score(best) <= 0 ||
    score(best) === score(runnerUp)
  ) {
    return { status: 'NO_CLEAR_LEADER' } as const;
  }
  return {
    status: 'RECOMMENDED' as const,
    startHour: best.hour,
    endHour: best.hour + timingBandHours,
    sampleSize: best.sampleSize,
    days: best.days,
    outcomes: best.outcomes,
    score: score(best),
    comparisonScore: score(runnerUp),
    comparedBands: eligible.length,
    currency: revenue ? [...currencies][0] : null,
  };
}

export async function campaignExperimentObservations(
  db: Prisma.TransactionClient,
  scope: { tenantId: string; campaignId: string; revision: number },
  sample: {
    senderId: string | null;
    startsAt: Date;
    endsAt: Date;
    controlPercent: number;
    primaryMetric: MarketingExperimentMetric;
    secondaryMetric: MarketingExperimentMetric | null;
    timeZone: string;
    previousWindows?: ExperimentObservationWindow[];
  },
  now: Date,
) {
  const until = new Date(Math.min(now.getTime(), sample.endsAt.getTime()));
  const windowClosed = now >= sample.endsAt;
  const windows = [
    { revision: scope.revision, startsAt: sample.startsAt, endsAt: until },
    ...(sample.previousWindows ?? []).filter((window) => window.endsAt <= now),
  ];
  const timingNeedsAttribution =
    sample.primaryMetric === 'CONVERSIONS' ||
    sample.primaryMetric === 'NET_REVENUE';
  const rows = await db.$queryRaw<ObservationRow[]>`
    WITH zone AS MATERIALIZED (
      SELECT coalesce((SELECT name FROM pg_timezone_names WHERE name = ${sample.timeZone}), 'UTC') AS name
    ), windows AS (
      SELECT * FROM jsonb_to_recordset(${JSON.stringify(windows)}::jsonb)
        AS w(revision integer, "startsAt" timestamp, "endsAt" timestamp)
    ), assignments AS (
      SELECT a.revision, a."recipientKey", a."experimentGroup" AS "group", a."executedAt",
        coalesce(a."purchaseSegment"::text, 'unknown') AS segment,
        w."startsAt", w."endsAt"
      FROM "MarketingCampaignSimulationRecipient" a
      JOIN windows w ON w.revision = a.revision
      WHERE a."tenantId" = ${scope.tenantId} AND a."campaignId" = ${scope.campaignId}
        AND a."experimentGroup" IS NOT NULL
    ), verified AS (
      SELECT a.revision, a."group", a.segment, a."recipientKey", a."endsAt", link.id AS "referenceId",
        link."expiresAt" AS "referenceExpiresAt", m."conversationId", x."channelId",
        x."providerMessageId", r."firstDeliveredAt" AS delivered,
        r."firstDeliveredAt" + make_interval(hours => ${timingFollowUpHours}::int) AS "followUpUntil",
        m."createdAt" AS sent
      FROM assignments a
      JOIN "MarketingExperimentExposure" x ON x."recipientKey" = a."recipientKey"
        AND x."tenantId" = ${scope.tenantId} AND x."campaignId" = ${scope.campaignId}
        AND x.revision = a.revision AND x."channelId" = ${sample.senderId}
      JOIN "Message" m ON m.id = x."messageId" AND m.direction = 'OUTBOUND'
        AND m."externalId" = x."providerMessageId"
      JOIN "Conversation" c ON c.id = m."conversationId"
        AND c."tenantId" = x."tenantId" AND c."channelId" = x."channelId"
      JOIN "Channel" ch ON ch.id = c."channelId" AND ch."tenantId" = c."tenantId"
        AND ch.type = 'WHATSAPP'
      JOIN "WhatsAppDeliveryReceipt" r ON r."channelId" = x."channelId"
        AND r."externalId" = x."providerMessageId" AND r.rank IN (2, 3)
      LEFT JOIN "MarketingReference" link ON link.id = x."referenceId" AND link."tenantId" = x."tenantId"
        AND link."campaignId" = x."campaignId" AND link.revision = x.revision
        AND link.variant = a."group"::text AND link.channel = 'WHATSAPP'
        AND link."createdAt" <= m."createdAt" AND link."expiresAt" > r."firstDeliveredAt"
      WHERE a."group" <> 'CONTROL'
        AND regexp_replace(c."externalThreadId", '^\\+', '') ~ '^[0-9]{5,20}$'
        AND a."recipientKey" = encode(sha256(convert_to(
          '[' || to_json(c."tenantId")::text || ',"WHATSAPP",' ||
          to_json(regexp_replace(c."externalThreadId", '^\\+', ''))::text || ']', 'UTF8'
        )), 'hex')
        AND m."createdAt" >= GREATEST(a."executedAt", a."startsAt")
        AND r."firstDeliveredAt" >= m."createdAt" AND r."firstDeliveredAt" < a."endsAt"
    ), candidates AS (
      -- Keep the requested revision intact. Older exposures only contribute
      -- to timing when they are the first eligible delivery for a recipient.
      SELECT v.*, ${windowClosed} AND "followUpUntil" <= "endsAt"
        AND (NOT ${timingNeedsAttribution} OR "referenceExpiresAt" >= "followUpUntil") AS eligible
      FROM verified v
    ), ranked AS (
      SELECT v.*, row_number() OVER (
        PARTITION BY "recipientKey" ORDER BY eligible DESC NULLS LAST, delivered, revision
      ) AS position
      FROM candidates v
      WHERE v.revision = ${scope.revision} OR eligible
    ), included AS (
      SELECT v.*, position = 1 AND eligible AS "forTiming"
      FROM ranked v
      WHERE v.revision = ${scope.revision} OR position = 1
    ), events AS (
      SELECT v.*, replies.total AS replies, replies.early AS "repliedInFollowUp",
        buttons.total AS "buttonInteractions", buttons.early AS "clickedInFollowUp"
      FROM included v
      CROSS JOIN LATERAL (
        SELECT count(*) AS total, count(*) FILTER (
          WHERE i.metadata #> '{whatsappReply,receivedAt}' < to_jsonb(floor(extract(epoch FROM v."followUpUntil") * 1000))
        ) > 0 AS early
        FROM "Message" i
          WHERE i."conversationId" = v."conversationId"
            AND i.direction = 'INBOUND' AND i."authorType" = 'BUYER'
            AND i."inboundKey" IS NOT NULL
            AND i.metadata #>> '{whatsappReply,externalId}' = v."providerMessageId"
            AND jsonb_typeof(i.metadata #> '{whatsappReply,receivedAt}') = 'number'
            AND i.metadata #> '{whatsappReply,receivedAt}' >= to_jsonb(floor(extract(epoch FROM v.delivered) * 1000))
            AND i.metadata #> '{whatsappReply,receivedAt}' < to_jsonb(floor(extract(epoch FROM v."endsAt") * 1000))
      ) replies
      CROSS JOIN LATERAL (
        SELECT count(*) AS total, count(*) FILTER (WHERE b."occurredAt" < v."followUpUntil") > 0 AS early
        FROM "WhatsAppButtonInteraction" b
          WHERE b."channelId" = v."channelId" AND b."parentId" = v."providerMessageId"
            AND b."occurredAt" >= v.delivered AND b."occurredAt" < v."endsAt"
      ) buttons
    ), interactions AS (
      SELECT "group", segment, count(*)::int AS exposed, count("referenceId")::int AS attributable,
        sum(replies)::int AS replies, sum("buttonInteractions")::int AS "buttonInteractions"
      FROM events WHERE revision = ${scope.revision}
      GROUP BY GROUPING SETS (("group"), (segment))
    ), paid_orders AS (
      SELECT v.revision, v."group", v.segment, v."recipientKey", o.currency,
        o."totalCents" - ${refundAmount} AS "netCents",
        payment.first < v."followUpUntil" AS early
      FROM included v
      JOIN "MarketingOrderAttribution" a ON a."tenantId" = ${scope.tenantId} AND a."referenceId" = v."referenceId"
      JOIN "Order" o ON o.id = a."orderId" AND o."tenantId" = a."tenantId"
      CROSS JOIN LATERAL (
        SELECT min(e."createdAt") AS first
        FROM "PaymentEvent" e WHERE e."orderId" = o.id AND e.status = 'paid'
            AND e."createdAt" >= o."createdAt" AND e."createdAt" < v."endsAt"
      ) payment
      WHERE o.status <> 'CANCELLED' AND o."createdAt" >= v.delivered
        AND o."createdAt" < v."endsAt" AND payment.first IS NOT NULL
    ), paid AS (
      SELECT "group", segment, currency, count(*)::int AS conversions, sum("netCents")::float8 AS "netCents"
      FROM paid_orders WHERE revision = ${scope.revision}
      GROUP BY GROUPING SETS (("group", currency), (segment, currency))
    ), commerce AS (
      SELECT "group", segment, sum(conversions)::int AS conversions,
        jsonb_agg(jsonb_build_object('currency', currency, 'netCents', "netCents") ORDER BY currency) AS revenue
      FROM paid GROUP BY "group", segment
    ), early_paid AS (
      SELECT revision, "recipientKey", sum("netCents") AS "netCents", min(currency) AS currency,
        count(DISTINCT currency) > 1 AS "mixedCurrencies"
      FROM paid_orders WHERE early GROUP BY revision, "recipientKey"
    ), timing_events AS (
      SELECT e.*, e.sent AT TIME ZONE 'UTC' AT TIME ZONE zone.name AS "localSent"
      FROM events e CROSS JOIN zone
      WHERE e."forTiming"
    ), timing AS (
      SELECT e."group", (extract(hour FROM e."localSent")::int / ${timingBandHours}::int) * ${timingBandHours}::int AS hour,
        count(*)::int AS "sampleSize", count(DISTINCT e."localSent"::date)::int AS days,
        count(*) FILTER (WHERE ${outcomeExpression(sample.primaryMetric)})::int AS outcomes,
        count(*) FILTER (WHERE ${outcomeExpression(sample.secondaryMetric)})::int AS "secondaryOutcomes",
        count(*) FILTER (WHERE e."referenceExpiresAt" >= e."followUpUntil")::int AS "coveredReferences",
        coalesce(sum(p."netCents"), 0)::float8 AS "netCents", min(p.currency) AS currency,
        count(DISTINCT p.currency) > 1 OR coalesce(bool_or(p."mixedCurrencies"), false) AS "mixedCurrencies"
      FROM timing_events e
      LEFT JOIN early_paid p ON p.revision = e.revision AND p."recipientKey" = e."recipientKey"
      GROUP BY e."group", hour
    ), timing_by_group AS (
      SELECT "group", jsonb_agg(to_jsonb(timing) - 'group' ORDER BY hour) AS bands
      FROM timing GROUP BY "group"
    ), revision_assignments AS (
      SELECT "group", segment, count(*)::int AS assigned
      FROM assignments WHERE revision = ${scope.revision} AND "group" <> 'CONTROL'
      GROUP BY GROUPING SETS (("group"), (segment))
      UNION ALL
      SELECT "group", NULL, count(*)::int FROM assignments
      WHERE revision = ${scope.revision} AND "group" = 'CONTROL' GROUP BY "group"
    ), dimensions AS (
      SELECT unnest(enum_range(NULL::"MarketingExperimentGroup")) AS "group", NULL::text AS segment
      UNION ALL
      SELECT NULL, segment FROM revision_assignments WHERE segment IS NOT NULL
    )
    SELECT g."group", g.segment, coalesce(a.assigned, 0) AS assigned, coalesce(i.exposed, 0) AS exposed,
      coalesce(i.attributable, 0) AS attributable,
      coalesce(i.replies, 0) AS replies, coalesce(i."buttonInteractions", 0) AS "buttonInteractions",
      coalesce(c.conversions, 0) AS conversions, coalesce(c.revenue, '[]'::jsonb) AS revenue,
      coalesce(t.bands, '[]'::jsonb) AS "timingBands", zone.name AS "timeZone"
    FROM dimensions g
    CROSS JOIN zone
    LEFT JOIN revision_assignments a ON a."group" = g."group" OR a.segment = g.segment
    LEFT JOIN interactions i ON i."group" = g."group" OR i.segment = g.segment
    LEFT JOIN commerce c ON c."group" = g."group" OR c.segment = g.segment
    LEFT JOIN timing_by_group t ON t."group" = g."group"
  `;
  const needsAttribution = [sample.primaryMetric, sample.secondaryMetric].some(
    (metric) => metric === 'CONVERSIONS' || metric === 'NET_REVENUE',
  );
  const groups: MarketingExperimentGroup[] =
    sample.controlPercent > 0 ? ['A', 'B', 'CONTROL'] : ['A', 'B'];
  const observed = (row: ObservationRow) => ({
    replies: row.replies,
    buttonInteractions: row.buttonInteractions,
    conversions: row.attributable ? row.conversions : null,
    revenue: row.attributable ? row.revenue : null,
  });
  const segments = Object.values(MarketingPurchaseSegment).flatMap(
    (segment) => {
      const row = rows.find((item) => item.segment === segment);
      if (!row) return [];
      const sampleSize = needsAttribution ? row.attributable : row.exposed;
      const sufficient = windowClosed && sampleSize >= descriptiveMinimum;
      return [
        {
          segment,
          assigned: row.assigned,
          verifiedExposures: row.exposed,
          attributableExposures: row.attributable,
          sampleSize,
          observed: sufficient ? observed(row) : null,
        },
      ];
    },
  );
  return {
    windowClosed,
    segments,
    unclassifiedAssignments:
      rows.find((row) => row.segment === 'unknown')?.assigned ?? 0,
    minimumPerGroup: descriptiveMinimum,
    interpretation: 'DESCRIPTIVE_ONLY' as const,
    timing: {
      timeZone: rows[0]?.timeZone ?? 'UTC',
      followUpHours: timingFollowUpHours,
      minimumPerBand: descriptiveMinimum,
      minimumDays: timingMinimumDays,
      minimumOutcomes: timingMinimumOutcomes,
      reviewedRevisions: windows.length,
      comparisons: windowClosed
        ? compareVariants(rows, sample.primaryMetric, sample.secondaryMetric)
        : [],
      groups: groups
        .filter((group) => group !== 'CONTROL')
        .map((group) => ({
          group,
          ...timingRecommendation(
            rows.find((item) => item.group === group)?.timingBands ?? [],
            windowClosed,
            sample.primaryMetric,
          ),
        })),
    },
    groups: groups.map((group) => {
      const row = rows.find((item) => item.group === group);
      const exposed = row?.exposed ?? 0;
      const attributable = row?.attributable ?? 0;
      const sampleSize = needsAttribution ? attributable : exposed;
      return {
        group,
        assigned: row?.assigned ?? 0,
        verifiedExposures: exposed,
        attributableExposures: attributable,
        sampleSize,
        sampleStatus:
          group === 'CONTROL'
            ? 'CONTROL_OUTCOMES_UNAVAILABLE'
            : exposed === 0
              ? 'NO_VERIFIED_EXPOSURES'
              : !windowClosed
                ? 'WINDOW_OPEN'
                : sampleSize < descriptiveMinimum
                  ? 'INSUFFICIENT_SAMPLE'
                  : 'DESCRIPTIVE_MINIMUM_MET',
        observed: row && exposed > 0 ? observed(row) : null,
      };
    }),
  };
}
