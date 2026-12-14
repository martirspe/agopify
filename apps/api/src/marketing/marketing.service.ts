import { Injectable } from '@nestjs/common';
import { PlanLimitsService } from '../billing/plan-limits.service';
import { PrismaService } from '../prisma/prisma.service';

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
