import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { MARKETING_PURPOSE } from './whatsapp-consent';

const DAY_MS = 86_400_000;
const RETENTION_BATCH_SIZE = 500;

const eraseEvidence = Prisma.sql`
  "messageKey" = COALESCE(e."messageKey", encode(sha256(convert_to(e."messageId", 'UTF8')), 'hex')),
  "conversationId" = NULL,
  "messageId" = NULL,
  "actorId" = NULL,
  "evidenceErasedAt" = CURRENT_TIMESTAMP
`;

@Injectable()
export class MarketingConsentRetentionService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(MarketingConsentRetentionService.name);
  private timer?: ReturnType<typeof setInterval>;
  private running = false;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  onModuleInit() {
    if (!this.cutoff() || this.config.get('NODE_ENV') === 'test') return;

    this.timer = setInterval(() => {
      const cutoff = this.cutoff();
      if (this.running || !cutoff) return;
      this.running = true;
      void this.eraseExpired(cutoff)
        .catch(() =>
          this.logger.error(
            'Could not erase expired marketing consent evidence',
          ),
        )
        .finally(() => {
          this.running = false;
        });
    }, 60_000);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  cutoff(now = Date.now()) {
    const days = Number(
      this.config.get('MARKETING_CONSENT_EVIDENCE_RETENTION_DAYS') ?? 0,
    );
    return days > 0 ? new Date(now - days * DAY_MS) : null;
  }

  eraseRecipient(tenantId: string, recipientKey: string) {
    return this.prisma.$executeRaw`
      UPDATE "MarketingConsentEvent" AS e
      SET ${eraseEvidence}
      WHERE e."tenantId" = ${tenantId} AND e."recipientKey" = ${recipientKey}
        AND e."channel" = 'WHATSAPP' AND e."purpose" = ${MARKETING_PURPOSE}
        AND e."evidenceErasedAt" IS NULL
    `;
  }

  eraseExpired(cutoff: Date) {
    return this.prisma.$executeRaw`
      WITH expired AS (
        SELECT "id", "tenantId"
        FROM "MarketingConsentEvent"
        WHERE "evidenceErasedAt" IS NULL AND "occurredAt" <= ${cutoff}
          AND "channel" = 'WHATSAPP' AND "purpose" = ${MARKETING_PURPOSE}
        ORDER BY "occurredAt", "id"
        LIMIT ${RETENTION_BATCH_SIZE}
        FOR UPDATE SKIP LOCKED
      )
      UPDATE "MarketingConsentEvent" AS e
      SET ${eraseEvidence}
      FROM expired
      WHERE e."id" = expired."id" AND e."tenantId" = expired."tenantId"
    `;
  }
}
