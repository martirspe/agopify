import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { MarketingPurchaseSegment, Prisma } from '@prisma/client';
import {
  CustomersService,
  CUSTOMER_CHANNELS,
  matchesSegment,
  inactiveCustomerCutoff,
} from '../customers/customers.service';
import { PlanLimitsService } from '../billing/plan-limits.service';
import { PrismaService } from '../prisma/prisma.service';
import { MarketingConsentRetentionService } from './marketing-consent-retention.service';
import {
  CONSENT_VERSION,
  MARKETING_PURPOSE,
  whatsappRecipientKey,
} from './whatsapp-consent';

type Profile = Awaited<ReturnType<CustomersService['profiles']>>[number];
type Selection = Rule | { members: string[] };
const batchSize = 250;

function parseSelection(input: unknown): Selection {
  if (input && typeof input === 'object' && Object.hasOwn(input, 'members')) {
    const { members } = input as { members: unknown };
    if (
      Object.keys(input).length === 1 &&
      Array.isArray(members) &&
      members.length > 0 &&
      members.length <= 1000 &&
      members.every(
        (key: unknown): key is string =>
          typeof key === 'string' &&
          /^(conversation|order|manual)-[A-Za-z0-9_-]{1,64}$/.test(key),
      )
    ) {
      return { members: [...new Set(members)].sort() };
    }
    throw new BadRequestException(
      'Selecciona entre 1 y 1000 clientes del CRM.',
    );
  }
  return parseAudienceRule(input);
}

export function* batches<T>(items: T[]) {
  for (let offset = 0; offset < items.length; offset += batchSize)
    yield items.slice(offset, offset + batchSize);
}

type Rule =
  | { all: Rule[] }
  | { any: Rule[] }
  | { not: Rule }
  | {
      field: 'paidOrders' | 'daysSincePurchase' | 'daysSinceActivity';
      op: 'gte' | 'lte';
      value: number;
    }
  | { field: 'channel' | 'name'; value: string }
  | { field: 'pendingPayment'; value: boolean }
  | { field: 'spend'; op: 'gte' | 'lte'; value: number; currency: string };

export function parseAudienceRule(input: unknown, depth = 0): Rule {
  if (!input || typeof input !== 'object' || Array.isArray(input) || depth > 5)
    throw new BadRequestException('Regla de audiencia inválida.');
  const rule = input as Record<string, unknown>;
  const exact = (...keys: string[]) =>
    Object.keys(rule).length === keys.length &&
    keys.every((key) => Object.hasOwn(rule, key));
  if (exact('all') || exact('any')) {
    const key = exact('all') ? 'all' : 'any';
    const children = rule[key];
    if (
      Array.isArray(children) &&
      children.length > 0 &&
      children.length <= 8
    ) {
      const parsed = children.map((child) =>
        parseAudienceRule(child, depth + 1),
      );
      return key === 'all' ? { all: parsed } : { any: parsed };
    }
  }
  if (exact('not')) return { not: parseAudienceRule(rule.not, depth + 1) };
  const numeric =
    typeof rule.value === 'number' &&
    Number.isSafeInteger(rule.value) &&
    rule.value >= 0;
  const op = rule.op === 'gte' || rule.op === 'lte' ? rule.op : null;
  if (
    exact('field', 'op', 'value') &&
    numeric &&
    op &&
    (rule.field === 'paidOrders' ||
      rule.field === 'daysSincePurchase' ||
      rule.field === 'daysSinceActivity')
  )
    return { field: rule.field, op, value: rule.value as number };
  if (
    exact('field', 'op', 'value', 'currency') &&
    rule.field === 'spend' &&
    numeric &&
    op &&
    typeof rule.currency === 'string' &&
    /^[A-Z]{3}$/.test(rule.currency)
  )
    return {
      field: 'spend',
      op,
      value: rule.value as number,
      currency: rule.currency,
    };
  if (
    exact('field', 'value') &&
    typeof rule.value === 'string' &&
    rule.value.trim() &&
    rule.value.length <= 128
  ) {
    if (rule.field === 'name')
      return { field: 'name', value: rule.value.trim() };
    if (
      rule.field === 'channel' &&
      CUSTOMER_CHANNELS.some((channel) => channel === rule.value)
    )
      return { field: 'channel', value: rule.value };
  }
  if (
    exact('field', 'value') &&
    rule.field === 'pendingPayment' &&
    typeof rule.value === 'boolean'
  )
    return { field: 'pendingPayment', value: rule.value };
  throw new BadRequestException('Regla de audiencia inválida.');
}

export function matchesAudience(
  profile: Profile,
  rule: Rule,
  now: Date,
): boolean {
  if ('all' in rule)
    return rule.all.every((child) => matchesAudience(profile, child, now));
  if ('any' in rule)
    return rule.any.some((child) => matchesAudience(profile, child, now));
  if ('not' in rule) return !matchesAudience(profile, rule.not, now);
  if (rule.field === 'channel')
    return profile.channels.some((channel) => channel === rule.value);
  if (rule.field === 'name')
    return (profile.name ?? '')
      .toLocaleLowerCase('es')
      .includes(rule.value.toLocaleLowerCase('es'));
  if (rule.field === 'pendingPayment')
    return profile.pendingPayment === rule.value;
  if (!('op' in rule)) return false;
  const days = (date: Date) =>
    Math.max(0, Math.floor((now.getTime() - date.getTime()) / 86400000));
  const value =
    rule.field === 'paidOrders'
      ? profile.paidOrderCount
      : rule.field === 'daysSinceActivity'
        ? days(profile.lastActivityAt)
        : rule.field === 'daysSincePurchase'
          ? profile.lastPaidOrderAt
            ? days(profile.lastPaidOrderAt)
            : null
          : rule.field === 'spend'
            ? (profile.totals.find((total) => total.currency === rule.currency)
                ?.totalCents ?? 0)
            : null;
  return (
    value !== null &&
    (rule.op === 'gte' ? value >= rule.value : value <= rule.value)
  );
}

@Injectable()
export class MarketingAudienceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly customers: CustomersService,
    private readonly limits: PlanLimitsService,
    private readonly retention: MarketingConsentRetentionService,
  ) {}

  private async assertAccess(tenantId: string) {
    if (!(await this.limits.canAccessMarketing(tenantId)))
      throw new ForbiddenException(
        'Marketing requiere un plan activo desde Crece.',
      );
  }

  async list(tenantId: string) {
    await this.assertAccess(tenantId);
    return this.prisma.marketingAudience.findMany({
      where: { tenantId },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
    });
  }

  async save(
    tenantId: string,
    name: string,
    rules: unknown,
    current?: { id: string; revision: number },
  ) {
    await this.assertAccess(tenantId);
    const selection = parseSelection(rules);
    if ('members' in selection) {
      const validKeys = new Set(
        (await this.customers.profiles(tenantId)).map((profile) => profile.key),
      );
      if (selection.members.some((key) => !validKeys.has(key)))
        throw new BadRequestException(
          'Uno o más clientes ya no están disponibles.',
        );
    }
    const data = {
      name: name.trim(),
      rules: selection,
    };
    if (!data.name)
      throw new BadRequestException('Indica el nombre de la audiencia.');
    if (!current)
      return this.prisma.marketingAudience.create({
        data: { tenantId, ...data },
      });
    const result = await this.prisma.marketingAudience.updateMany({
      where: { tenantId, id: current.id, revision: current.revision },
      data: { ...data, revision: { increment: 1 } },
    });
    if (!result.count)
      throw new ConflictException('La audiencia cambió o no está disponible.');
    return this.read(tenantId, current.id);
  }

  private async read(tenantId: string, id: string) {
    const audience = await this.prisma.marketingAudience.findFirst({
      where: { tenantId, id },
    });
    if (!audience) throw new NotFoundException('Audiencia no encontrada.');
    return audience;
  }

  async preview(tenantId: string, rules: unknown) {
    await this.assertAccess(tenantId);
    const result = await this.evaluate(tenantId, parseSelection(rules));
    return {
      contacts: result.customerKeys.length,
      eligibleRecipients: result.eligibleRecipientKeys.length,
      customerKeys: result.customerKeys.slice(0, 25),
    };
  }

  async snapshot(tenantId: string, id: string, revision: number) {
    await this.assertAccess(tenantId);
    const audience = await this.read(tenantId, id);
    if (audience.revision !== revision)
      throw new ConflictException('La audiencia cambió.');
    const result = await this.evaluate(
      tenantId,
      parseSelection(audience.rules),
    );
    return this.prisma.$transaction(async (tx) => {
      const [current] = await tx.$queryRaw<{ revision: number }[]>`
        SELECT revision FROM "MarketingAudience"
        WHERE "tenantId" = ${tenantId} AND id = ${id} FOR UPDATE
      `;
      if (current?.revision !== revision)
        throw new ConflictException('La audiencia cambió.');
      return tx.marketingAudienceSnapshot.create({
        data: {
          tenantId,
          audienceId: id,
          revision,
          rules: audience.rules as Prisma.InputJsonValue,
          customerKeys: result.customerKeys,
          eligibleRecipientKeys: result.eligibleRecipientKeys,
        },
      });
    });
  }

  async addTag(tenantId: string, key: string, tag: string) {
    await this.assertAccess(tenantId);
    const profile = await this.customers.get(tenantId, key);
    const { count } = await this.prisma.marketingCustomerTag.createMany({
      data: { tenantId, customerKey: profile.key, tag },
      skipDuplicates: true,
    });
    return { customerKey: profile.key, tag, added: count === 1 };
  }

  async customersPage(tenantId: string, q: string, page: number) {
    await this.assertAccess(tenantId);
    const result = await this.customers.list(tenantId, {
      q,
      page,
      sort: 'name',
      direction: 'asc',
    });
    return {
      ...result,
      items: result.items.map(({ key, name }) => ({ key, name })),
    };
  }

  async previewForSender(tenantId: string, id: string, senderId: string) {
    await this.assertAccess(tenantId);
    const audience = await this.read(tenantId, id);
    const result = await this.evaluate(
      tenantId,
      parseSelection(audience.rules),
      senderId,
    );
    return {
      revision: audience.revision,
      selected: result.customerKeys.length,
      eligibleRecipientKeys: result.eligibleRecipientKeys,
      purchaseSegments: result.purchaseSegments,
    };
  }

  private async evaluate(
    tenantId: string,
    selection: Selection,
    senderId?: string,
  ) {
    const now = new Date();
    const candidates = await this.customers.profiles(tenantId);
    let profiles: Profile[];
    if ('members' in selection) {
      const members = new Set(selection.members);
      profiles = candidates.filter((profile) => members.has(profile.key));
    } else {
      profiles = candidates.filter((profile) =>
        matchesAudience(profile, selection, now),
      );
    }
    const customerKeys = profiles.map((profile) => profile.key).sort();
    const ids = profiles.flatMap((profile) =>
      profile.conversationId ? [profile.conversationId] : [],
    );
    const eligible = await this.eligibleConversations(tenantId, ids, senderId);
    const eligibleRecipientKeys = [...new Set(eligible.values())].sort();
    const purchaseSegments = new Map<string, MarketingPurchaseSegment | null>();
    if (senderId) {
      const cutoff = inactiveCustomerCutoff(now);
      for (const profile of profiles) {
        const key =
          profile.conversationId && eligible.get(profile.conversationId);
        if (!key) continue;
        const segment = Object.values(MarketingPurchaseSegment).find((value) =>
          matchesSegment(profile, value, cutoff),
        );
        const previous = purchaseSegments.get(key);
        purchaseSegments.set(
          key,
          previous === undefined || previous === segment
            ? (segment ?? null)
            : null,
        );
      }
    }
    return { customerKeys, eligibleRecipientKeys, purchaseSegments };
  }

  async eligibleConversations(
    tenantId: string,
    ids: string[],
    senderId?: string,
  ) {
    const cutoff = this.retention.cutoff();
    return this.prisma.$transaction(
      async (tx) => {
        const recipients = new Map<string, string>();
        for (const batch of batches(ids)) {
          const conversations = await tx.conversation.findMany({
            where: {
              tenantId,
              id: { in: batch },
              ...(senderId && { channelId: senderId }),
              channel: {
                tenantId,
                type: 'WHATSAPP',
                healthStatus: 'CONNECTED',
              },
            },
            select: { id: true, externalThreadId: true },
          });
          for (const row of conversations) {
            const key =
              row.externalThreadId &&
              whatsappRecipientKey(tenantId, row.externalThreadId);
            if (key) recipients.set(row.id, key);
          }
        }
        const eligible = new Set<string>();
        for (const batch of batches([...new Set(recipients.values())])) {
          const rows = await tx.$queryRaw<
            { recipientKey: string }[]
          >(Prisma.sql`
          SELECT latest."recipientKey"
          FROM unnest(ARRAY[${Prisma.join(batch)}]::text[]) AS recipient(key)
          CROSS JOIN LATERAL (
            SELECT "recipientKey", "status", "version", "evidenceErasedAt", "occurredAt"
            FROM "MarketingConsentEvent"
            WHERE "tenantId" = ${tenantId} AND "recipientKey" = recipient.key
              AND "channel" = 'WHATSAPP' AND "purpose" = ${MARKETING_PURPOSE}
            ORDER BY "occurredAt" DESC, "status" DESC, "evidenceErasedAt" DESC NULLS LAST
            LIMIT 1
          ) latest
          WHERE latest."status" = 'GRANTED' AND latest."version" = ${CONSENT_VERSION}
            AND latest."evidenceErasedAt" IS NULL
            ${cutoff ? Prisma.sql`AND latest."occurredAt" > ${cutoff.toISOString()}::timestamptz AT TIME ZONE 'UTC'` : Prisma.empty}
        `);
          for (const row of rows) eligible.add(row.recipientKey);
        }
        return new Map([...recipients].filter(([, key]) => eligible.has(key)));
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
}
