import {
  BadGatewayException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import type {
  MarketingTemplateCategoryChange,
  MarketingTemplateQuality,
  MarketingTemplateStatus,
} from '@prisma/client';
import { PlanLimitsService } from '../billing/plan-limits.service';
import { MetaWhatsAppClient } from '../channels/meta-whatsapp.client';
import { PrismaService } from '../prisma/prisma.service';
import { applyTemplateChange } from './marketing-template-status';
import { resolveMarketingWhatsAppConnection } from './marketing-whatsapp-connection';

@Injectable()
export class MarketingTemplateCatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly limits: PlanLimitsService,
    private readonly meta: MetaWhatsAppClient,
  ) {}

  async inspect(tenantId: string, channelId: string) {
    await this.assertPlan(tenantId);
    const { wabaId } = await resolveMarketingWhatsAppConnection(
      this.prisma,
      tenantId,
      channelId,
    );
    return { ...(await this.readCatalog(tenantId, wabaId)), wabaId };
  }

  async sync(tenantId: string, channelId: string) {
    await this.assertPlan(tenantId);
    const connection = await resolveMarketingWhatsAppConnection(
      this.prisma,
      tenantId,
      channelId,
    );
    const [{ startedAt }] = await this.prisma.$queryRaw<
      { startedAt: string }[]
    >`
      SELECT timezone('UTC', clock_timestamp())::text AS "startedAt"
    `;
    const result = await this.meta.listMessageTemplateCatalog(connection);
    if (!result.ok) throw new BadGatewayException(result.error);

    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        SELECT pg_advisory_xact_lock(hashtextextended(${`wa:tenant:${tenantId}`}, 0))
      `;
      const current = await resolveMarketingWhatsAppConnection(
        tx,
        tenantId,
        channelId,
      );
      if (
        current.wabaId !== connection.wabaId ||
        current.phoneNumberId !== connection.phoneNumberId ||
        current.accessToken !== connection.accessToken ||
        current.appSecretEnc !== connection.appSecretEnc
      ) {
        throw new ConflictException(
          'La conexión cambió durante la sincronización. Inténtalo de nuevo.',
        );
      }
      const changes = await tx.$queryRaw<MarketingTemplateStatus[]>`
        SELECT * FROM "MarketingTemplateStatus"
        WHERE "tenantId" = ${tenantId} AND "wabaId" = ${connection.wabaId}
          AND ("receivedAt" >= CAST(${startedAt} AS timestamp) OR "occurredAt" >= CAST(${startedAt} AS timestamp))
      `;
      const qualityChanges = await tx.$queryRaw<MarketingTemplateQuality[]>`
        SELECT * FROM "MarketingTemplateQuality"
        WHERE "tenantId" = ${tenantId} AND "wabaId" = ${connection.wabaId}
          AND ("receivedAt" >= CAST(${startedAt} AS timestamp) OR "occurredAt" >= CAST(${startedAt} AS timestamp))
      `;
      const categoryChanges = await tx.$queryRaw<
        MarketingTemplateCategoryChange[]
      >`
        SELECT * FROM "MarketingTemplateCategoryChange"
        WHERE "tenantId" = ${tenantId} AND "wabaId" = ${connection.wabaId}
          AND ("receivedAt" >= CAST(${startedAt} AS timestamp) OR "occurredAt" >= CAST(${startedAt} AS timestamp))
      `;
      const categoryById = new Map(
        categoryChanges.map((change) => [change.remoteTemplateId, change]),
      );
      const qualityById = new Map(
        qualityChanges.map((change) => [change.remoteTemplateId, change]),
      );
      const byId = new Map(
        changes.map((change) => [change.remoteTemplateId, change]),
      );
      const templates = result.templates.map((template) => {
        const change = byId.get(template.id);
        const current = change
          ? applyTemplateChange(template, change)
          : template;
        const quality = qualityById.get(template.id);
        const withQuality = quality
          ? applyTemplateChange(current, quality)
          : current;
        const category = categoryById.get(template.id);
        return category
          ? applyTemplateChange(withQuality, category)
          : withQuality;
      });
      await tx.$executeRaw`
        INSERT INTO "MarketingTemplateCatalog"
          ("tenantId", "wabaId", "templates", "syncStartedAt", "syncedAt")
        VALUES
          (${tenantId}, ${connection.wabaId}, CAST(${JSON.stringify(templates)} AS jsonb),
            CAST(${startedAt} AS timestamp), timezone('UTC', clock_timestamp()))
        ON CONFLICT ("tenantId", "wabaId") DO UPDATE SET
          "templates" = EXCLUDED."templates",
          "syncStartedAt" = EXCLUDED."syncStartedAt",
          "syncedAt" = EXCLUDED."syncedAt"
        WHERE "MarketingTemplateCatalog"."syncStartedAt" < EXCLUDED."syncStartedAt"
      `;
    });
    return this.readCatalog(tenantId, connection.wabaId);
  }

  private async readCatalog(tenantId: string, wabaId: string) {
    const catalog = await this.prisma.marketingTemplateCatalog.findUnique({
      where: { tenantId_wabaId: { tenantId, wabaId } },
      select: { templates: true, syncedAt: true },
    });
    return {
      templates: catalog?.templates ?? [],
      syncedAt: catalog?.syncedAt ?? null,
      capabilities: {
        readCatalog: true,
        manualSync: true,
        liveDispatch: false,
      },
    };
  }

  private async assertPlan(tenantId: string) {
    if (!(await this.limits.canAccessMarketing(tenantId))) {
      throw new ForbiddenException(
        'Marketing requiere un plan activo desde Crece.',
      );
    }
  }
}
