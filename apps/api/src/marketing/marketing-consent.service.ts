import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PlanLimitsService } from '../billing/plan-limits.service';
import { PrismaService } from '../prisma/prisma.service';
import { MarketingConsentRetentionService } from './marketing-consent-retention.service';
import {
  CONSENT_VERSION,
  MARKETING_PURPOSE,
  whatsappRecipientKey,
} from './whatsapp-consent';

@Injectable()
export class MarketingConsentService {
  constructor(
    private readonly limits: PlanLimitsService,
    private readonly prisma: PrismaService,
    private readonly retention: MarketingConsentRetentionService,
  ) {}

  async inspect(tenantId: string, conversationId: string) {
    await this.assertPlan(tenantId);
    const recipientKey = await this.resolveRecipient(tenantId, conversationId);
    const latest = await this.prisma.marketingConsentEvent.findFirst({
      where: {
        tenantId,
        recipientKey,
        channel: 'WHATSAPP',
        purpose: MARKETING_PURPOSE,
      },
      orderBy: [
        { occurredAt: 'desc' },
        { status: 'desc' },
        { evidenceErasedAt: { sort: 'desc', nulls: 'last' } },
      ],
      select: {
        status: true,
        version: true,
        occurredAt: true,
        source: true,
        evidenceErasedAt: true,
      },
    });
    const cutoff = this.retention.cutoff();
    const validGrant =
      latest &&
      !latest.evidenceErasedAt &&
      (!cutoff || latest.occurredAt > cutoff);
    const event =
      latest && (latest.status === 'REVOKED' || validGrant)
        ? {
            status: latest.status,
            version: latest.version,
            occurredAt: latest.occurredAt,
            source: latest.source,
          }
        : null;
    const status =
      event?.status === 'REVOKED'
        ? 'REVOKED'
        : event?.version === CONSENT_VERSION
          ? 'GRANTED'
          : 'UNKNOWN';
    const reason =
      status === 'REVOKED'
        ? 'RECIPIENT_OPTED_OUT'
        : status === 'UNKNOWN'
          ? 'CONSENT_MISSING'
          : 'DISPATCH_DISABLED';
    return { status, event, dispatch: { decision: 'DENY' as const, reason } };
  }

  async revoke(tenantId: string, conversationId: string, actorId: string) {
    await this.assertPlan(tenantId);
    const recipientKey = await this.resolveRecipient(tenantId, conversationId);
    await this.prisma.marketingConsentEvent.create({
      data: {
        tenantId,
        recipientKey,
        conversationId,
        actorId,
        channel: 'WHATSAPP',
        purpose: MARKETING_PURPOSE,
        status: 'REVOKED',
        source: 'OPERATOR',
        version: CONSENT_VERSION,
        occurredAt: new Date(),
      },
    });
  }

  async eraseEvidence(tenantId: string, conversationId: string) {
    const recipientKey = await this.resolveRecipient(tenantId, conversationId);
    await this.retention.eraseRecipient(tenantId, recipientKey);
  }

  private async assertPlan(tenantId: string) {
    if (!(await this.limits.canAccessMarketing(tenantId))) {
      throw new ForbiddenException(
        'Marketing requiere un plan activo desde Crece.',
      );
    }
  }

  private async resolveRecipient(tenantId: string, conversationId: string) {
    const conversation = await this.prisma.conversation.findFirst({
      where: {
        id: conversationId,
        tenantId,
        channel: { tenantId, type: 'WHATSAPP' },
      },
      select: { externalThreadId: true },
    });
    const key = conversation?.externalThreadId
      ? whatsappRecipientKey(tenantId, conversation.externalThreadId)
      : null;
    if (!key)
      throw new NotFoundException('Conversación de WhatsApp no encontrada.');
    return key;
  }
}
