import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PlanLimitsService } from '../billing/plan-limits.service';
import { PrismaService } from '../prisma/prisma.service';
import { WHATSAPP_MARKETING_CAPABILITIES } from './marketing-channel-capabilities';

@Injectable()
export class MarketingControlsService {
  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly limits: PlanLimitsService,
  ) {}

  async inspect(tenantId: string, channelId: string) {
    await this.assertEnabled(tenantId);
    const sender = await this.prisma.channel.findFirst({
      where: { id: channelId, tenantId, type: 'WHATSAPP' },
      select: {
        marketingPaused: true,
        healthStatus: true,
        externalId: true,
        tenant: { select: { marketingPaused: true, suspendedAt: true } },
      },
    });
    if (!sender)
      throw new NotFoundException('Emisor de WhatsApp no encontrado.');

    const blockers = ['DISPATCH_DISABLED'];
    if (this.config.get<string>('MARKETING_WHATSAPP_ENABLED') !== 'true') {
      blockers.push('WHATSAPP_DISABLED');
    }
    if (sender.tenant.suspendedAt) blockers.push('TENANT_SUSPENDED');
    if (sender.tenant.marketingPaused) blockers.push('TENANT_PAUSED');
    if (sender.marketingPaused) blockers.push('SENDER_PAUSED');
    if (sender.healthStatus !== 'CONNECTED' || !sender.externalId) {
      blockers.push('SENDER_UNAVAILABLE');
    }
    return {
      capabilities: WHATSAPP_MARKETING_CAPABILITIES,
      tenantPaused: sender.tenant.marketingPaused,
      senderPaused: sender.marketingPaused,
      dispatch: { decision: 'DENY' as const, blockers },
    };
  }

  async setPaused(
    tenantId: string,
    actorId: string,
    paused: boolean,
    channelId?: string,
  ) {
    await this.assertEnabled(tenantId);
    await this.prisma.$transaction(async (tx) => {
      const changes =
        channelId === undefined
          ? await tx.tenant.updateMany({
              where: { id: tenantId, marketingPaused: !paused },
              data: { marketingPaused: paused },
            })
          : await tx.channel.updateMany({
              where: {
                id: channelId,
                tenantId,
                type: 'WHATSAPP',
                marketingPaused: !paused,
              },
              data: { marketingPaused: paused },
            });
      if (changes.count === 0) {
        const exists =
          channelId === undefined
            ? await tx.tenant.count({ where: { id: tenantId } })
            : await tx.channel.count({
                where: { id: channelId, tenantId, type: 'WHATSAPP' },
              });
        if (!exists)
          throw new NotFoundException('Control de Marketing no encontrado.');
        return;
      }
      await tx.marketingControlChange.create({
        data: { tenantId, actorId, paused, channelId },
      });
    });
  }

  private async assertEnabled(tenantId: string) {
    if (!(await this.limits.canAccessMarketing(tenantId))) {
      throw new ForbiddenException(
        'Marketing requiere un plan activo desde Crece.',
      );
    }
  }
}
