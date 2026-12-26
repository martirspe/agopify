import {
  MarketingTemplateCategory,
  MarketingTemplateReviewStatus,
  Prisma,
} from '@prisma/client';
import type { MarketingTemplateStatus } from '@prisma/client';
import {
  asWhatsAppMetadata,
  publicWhatsAppMetadata,
} from '../channels/whatsapp-metadata';
import type { PrismaService } from '../prisma/prisma.service';

const eventStatuses = new Map<string, string>([
  ['APPROVED', 'APPROVED'],
  ['REJECTED', 'REJECTED'],
  ['PAUSED', 'PAUSED'],
  ['DISABLED', 'DISABLED'],
  ['PENDING', 'PENDING'],
  ['IN_APPEAL', 'IN_APPEAL'],
  ['PENDING_DELETION', 'PENDING_DELETION'],
  ['DELETED', 'DELETED'],
  ['REINSTATED', 'APPROVED'],
  ['FLAGGED', 'FLAGGED'],
]);

const qualityRank = new Map([
  ['GREEN', 0],
  ['YELLOW', 1],
  ['UNKNOWN', 2],
  ['RED', 3],
]);

type TemplateChange = {
  new_quality_score?: string;
  new_category?: string;
  event?: string;
  message_template_id?: number | string;
  message_template_name?: string;
  message_template_language?: string;
  reason?: string;
};

type Scope = { tenantId: string; channelId: string; phoneNumberId: string };

type TemplateIdentity = Pick<
  MarketingTemplateStatus,
  'remoteTemplateId' | 'name' | 'language'
>;

export function applyTemplateChange(
  template: Prisma.JsonValue,
  change: TemplateIdentity &
    (
      | { status: string; reason: string | null }
      | { score: string }
      | { category: MarketingTemplateCategory }
    ),
) {
  if (
    !template ||
    typeof template !== 'object' ||
    Array.isArray(template) ||
    template.id !== change.remoteTemplateId ||
    template.name !== change.name ||
    template.language !== change.language
  )
    return template;
  if ('category' in change) return { ...template, category: change.category };
  if ('score' in change) {
    return { ...template, quality_score: { score: change.score } };
  }
  const updated: Prisma.JsonObject = { ...template, status: change.status };
  if (change.reason) updated.rejected_reason = change.reason;
  else delete updated.rejected_reason;
  return updated;
}

export async function applyTemplateUpdate(
  prisma: PrismaService,
  field:
    | 'message_template_status_update'
    | 'message_template_quality_update'
    | 'template_category_update',
  wabaId: string | undefined,
  time: number | undefined,
  value: TemplateChange | undefined,
  scope?: Scope,
) {
  if (
    typeof wabaId !== 'string' ||
    !/^\d{1,32}$/u.test(wabaId) ||
    typeof time !== 'number' ||
    !Number.isSafeInteger(time) ||
    time <= 0 ||
    time > Math.floor(Date.now() / 1000) + 300 ||
    !value
  )
    return;
  const id = value.message_template_id;
  const remoteTemplateId =
    typeof id === 'number' && Number.isSafeInteger(id) ? String(id) : id;
  const name = value.message_template_name;
  const language = value.message_template_language;
  const score = value.new_quality_score;
  const category =
    typeof value.new_category === 'string' &&
    Object.hasOwn(MarketingTemplateCategory, value.new_category)
      ? (value.new_category as MarketingTemplateCategory)
      : undefined;
  const status = eventStatuses.get(value.event ?? '');
  if (
    typeof remoteTemplateId !== 'string' ||
    !/^\d{1,32}$/u.test(remoteTemplateId) ||
    typeof name !== 'string' ||
    !/^[a-z0-9_]{1,512}$/u.test(name) ||
    typeof language !== 'string' ||
    !/^[a-z]{2,3}(?:_[A-Z]{2})?$/u.test(language) ||
    (field === 'message_template_quality_update'
      ? !score || !qualityRank.has(score)
      : field === 'template_category_update'
        ? !category
        : !status)
  )
    return;
  const reason =
    status === 'REJECTED' &&
    typeof value.reason === 'string' &&
    /^[A-Z0-9_]{1,128}$/u.test(value.reason) &&
    value.reason !== 'NONE'
      ? value.reason
      : null;
  const occurredAt = new Date(time * 1000);

  await prisma.$transaction(async (tx) => {
    const findOwners = async () => {
      const channels = await tx.channel.findMany({
        where: {
          type: 'WHATSAPP',
          healthStatus: { in: ['CONNECTED', 'DEGRADED'] },
          metadata: { path: ['wabaId'], equals: wabaId },
          ...(scope && { id: scope.channelId, tenantId: scope.tenantId }),
        },
        select: { tenantId: true, externalId: true, metadata: true },
      });
      const owners = new Set<string>();
      for (const channel of channels) {
        const metadata = asWhatsAppMetadata(channel.metadata);
        if (
          !metadata?.accessToken ||
          !channel.externalId ||
          metadata.phoneNumberId !== channel.externalId
        )
          continue;
        if (
          scope
            ? scope.phoneNumberId !== channel.externalId
            : metadata.appSecretEnc
        )
          continue;
        if (
          !scope &&
          publicWhatsAppMetadata(channel.metadata)?.onboarding === 'MANUAL'
        )
          continue;
        owners.add(channel.tenantId);
      }
      return owners.size === 1 ? [...owners][0] : undefined;
    };
    const tenantId = await findOwners();
    if (!tenantId) return;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'wa:tenant:' + tenantId}, 0))`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'wa:waba:' + wabaId}, 0))`;
    if ((await findOwners()) !== tenantId) return;
    const key = { tenantId, wabaId, remoteTemplateId };
    const catalog = await tx.marketingTemplateCatalog.findUnique({
      where: { tenantId_wabaId: { tenantId, wabaId } },
    });
    if (catalog && time < Math.floor(catalog.syncStartedAt.getTime() / 1000))
      return;
    const templates = Array.isArray(catalog?.templates)
      ? catalog.templates
      : [];
    const identity = { ...key, name, language, occurredAt };
    const updateCatalog = async (
      change: Parameters<typeof applyTemplateChange>[1],
    ) => {
      if (!catalog) return false;
      const updated = templates.map((template) =>
        applyTemplateChange(template, change),
      );
      if (!updated.some((item, index) => item !== templates[index]))
        return false;
      await tx.marketingTemplateCatalog.update({
        where: { tenantId_wabaId: { tenantId, wabaId } },
        data: { templates: updated },
      });
      return true;
    };
    if (field === 'template_category_update') {
      if (!category || !catalog) return;
      const previous = await tx.marketingTemplateCategoryChange.findUnique({
        where: { tenantId_wabaId_remoteTemplateId: key },
      });
      if (
        previous &&
        (previous.name !== name ||
          previous.language !== language ||
          previous.occurredAt >= occurredAt)
      )
        return;
      if (!(await updateCatalog({ ...identity, category }))) return;
      await tx.$executeRaw`
        INSERT INTO "MarketingTemplateCategoryChange"
          ("tenantId", "wabaId", "remoteTemplateId", "name", "language", "category", "occurredAt", "receivedAt")
        VALUES (${tenantId}, ${wabaId}, ${remoteTemplateId}, ${name}, ${language}, CAST(${category} AS "MarketingTemplateCategory"), ${occurredAt}, timezone('UTC', clock_timestamp()))
        ON CONFLICT ("tenantId", "wabaId", "remoteTemplateId") DO UPDATE SET
          "category" = EXCLUDED."category", "occurredAt" = EXCLUDED."occurredAt", "receivedAt" = EXCLUDED."receivedAt"
      `;
      return;
    }
    if (field === 'message_template_quality_update') {
      if (!catalog || !score) return;
      const previous = await tx.marketingTemplateQuality.findUnique({
        where: { tenantId_wabaId_remoteTemplateId: key },
      });
      if (
        previous &&
        (previous.name !== name ||
          previous.language !== language ||
          previous.occurredAt > occurredAt ||
          (previous.occurredAt.getTime() === occurredAt.getTime() &&
            qualityRank.get(previous.score)! >= qualityRank.get(score)!))
      )
        return;
      if (!(await updateCatalog({ ...identity, score }))) return;
      await tx.$executeRaw`
        INSERT INTO "MarketingTemplateQuality"
          ("tenantId", "wabaId", "remoteTemplateId", "name", "language", "score", "occurredAt", "receivedAt")
        VALUES (${tenantId}, ${wabaId}, ${remoteTemplateId}, ${name}, ${language}, ${score}, ${occurredAt}, timezone('UTC', clock_timestamp()))
        ON CONFLICT ("tenantId", "wabaId", "remoteTemplateId") DO UPDATE SET
          "score" = EXCLUDED."score", "occurredAt" = EXCLUDED."occurredAt", "receivedAt" = EXCLUDED."receivedAt"
      `;
      return;
    }
    if (!status) return;
    const previous = await tx.marketingTemplateStatus.findUnique({
      where: { tenantId_wabaId_remoteTemplateId: key },
    });
    if (previous && (previous.name !== name || previous.language !== language))
      return;
    if (
      previous &&
      (previous.occurredAt > occurredAt ||
        (previous.occurredAt.getTime() === occurredAt.getTime() &&
          (previous.status !== 'APPROVED' || status === 'APPROVED')))
    )
      return;

    const matched = await updateCatalog({ ...identity, status, reason });
    let reviews = 0;
    if (Object.hasOwn(MarketingTemplateReviewStatus, status)) {
      const result = await tx.marketingTemplateReviewSubmission.updateMany({
        where: {
          ...key,
          mode: 'REMOTE',
          submittedAt: { lt: new Date((time + 1) * 1000) },
          AND: [
            { requestSnapshot: { path: ['name'], equals: name } },
            { requestSnapshot: { path: ['language'], equals: language } },
          ],
        },
        data: {
          status: status as MarketingTemplateReviewStatus,
          reconciledAt: occurredAt,
        },
      });
      reviews = result.count;
    }
    if (!matched && !reviews) return;
    await tx.$executeRaw`
      INSERT INTO "MarketingTemplateStatus"
        ("tenantId", "wabaId", "remoteTemplateId", "name", "language", "status", "reason", "occurredAt", "receivedAt")
      VALUES (${tenantId}, ${wabaId}, ${remoteTemplateId}, ${name}, ${language}, ${status}, ${reason}, ${occurredAt}, timezone('UTC', clock_timestamp()))
      ON CONFLICT ("tenantId", "wabaId", "remoteTemplateId") DO UPDATE SET
        "name" = EXCLUDED."name", "language" = EXCLUDED."language", "status" = EXCLUDED."status",
        "reason" = EXCLUDED."reason", "occurredAt" = EXCLUDED."occurredAt", "receivedAt" = EXCLUDED."receivedAt"
    `;
  });
}
