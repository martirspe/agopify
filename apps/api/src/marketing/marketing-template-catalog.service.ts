import {
  BadGatewayException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PlanLimitsService } from '../billing/plan-limits.service';
import { MetaWhatsAppClient } from '../channels/meta-whatsapp.client';
import { asWhatsAppMetadata } from '../channels/whatsapp-metadata';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class MarketingTemplateCatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly limits: PlanLimitsService,
    private readonly meta: MetaWhatsAppClient,
  ) {}

  async inspect(tenantId: string, channelId: string) {
    await this.assertPlan(tenantId);
    const { wabaId } = await this.resolveConnection(tenantId, channelId);
    return this.readCatalog(tenantId, wabaId);
  }

  async sync(tenantId: string, channelId: string) {
    await this.assertPlan(tenantId);
    const connection = await this.resolveConnection(tenantId, channelId);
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
      const current = await this.resolveConnection(tenantId, channelId, tx);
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
      await tx.$executeRaw`
        INSERT INTO "MarketingTemplateCatalog"
          ("tenantId", "wabaId", "templates", "syncStartedAt", "syncedAt")
        VALUES
          (${tenantId}, ${connection.wabaId}, CAST(${JSON.stringify(result.templates)} AS jsonb),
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

  private async resolveConnection(
    tenantId: string,
    channelId: string,
    db: Pick<PrismaService, 'channel'> = this.prisma,
  ) {
    const channel = await db.channel.findFirst({
      where: { id: channelId, tenantId, type: 'WHATSAPP' },
      select: {
        metadata: true,
        externalId: true,
        healthStatus: true,
        tenant: { select: { suspendedAt: true } },
      },
    });
    if (!channel)
      throw new NotFoundException('Emisor de WhatsApp no encontrado.');
    if (channel.tenant.suspendedAt)
      throw new ForbiddenException('El comercio está suspendido.');
    const metadata = asWhatsAppMetadata(channel.metadata);
    if (
      !metadata?.wabaId ||
      !/^\d+$/.test(metadata.wabaId) ||
      !channel.externalId ||
      channel.healthStatus !== 'CONNECTED' ||
      channel.externalId !== metadata.phoneNumberId
    ) {
      throw new ConflictException(
        'Conecta un emisor de WhatsApp con una cuenta válida para consultar sus plantillas.',
      );
    }
    return { ...metadata, wabaId: metadata.wabaId };
  }
}
