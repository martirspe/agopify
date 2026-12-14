import { ForbiddenException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PlanLimitsService } from '../billing/plan-limits.service';
import type { AuthUserPayload } from '../common/types/auth-user';
import { PrismaService } from '../prisma/prisma.service';
import { MarketingController } from './marketing.controller';
import { MarketingService } from './marketing.service';

describe('Marketing overview', () => {
  const user: AuthUserPayload = {
    userId: 'test-user',
    tenantId: 'tenant-a',
    email: 'operator@example.test',
    membershipRole: 'OWNER',
  };
  const count = jest.fn();
  const canAccessMarketing = jest.fn();
  let controller: MarketingController;

  beforeEach(async () => {
    jest.resetAllMocks();
    const module = await Test.createTestingModule({
      controllers: [MarketingController],
      providers: [
        MarketingService,
        { provide: PrismaService, useValue: { channel: { count } } },
        { provide: PlanLimitsService, useValue: { canAccessMarketing } },
      ],
    }).compile();
    controller = module.get(MarketingController);
  });

  it('keeps the overview off for an ineligible plan', async () => {
    canAccessMarketing.mockResolvedValue(false);
    await expect(controller.overview(user)).resolves.toEqual({
      enabled: false,
      reason: 'PLAN_REQUIRED',
    });
    expect(count).not.toHaveBeenCalled();
  });

  it('rejects agents before accessing configuration or channels', () => {
    expect(() =>
      controller.overview({ ...user, membershipRole: 'AGENT' }),
    ).toThrow(ForbiddenException);
    expect(canAccessMarketing).not.toHaveBeenCalled();
    expect(count).not.toHaveBeenCalled();
  });

  it.each(['OWNER', 'ADMIN'])(
    'counts only connected senders in the session tenant for %s and denies dispatch',
    async (membershipRole) => {
      canAccessMarketing.mockResolvedValue(true);
      count.mockResolvedValue(2);
      await expect(
        controller.overview({ ...user, membershipRole }),
      ).resolves.toEqual({
        enabled: true,
        whatsapp: { connectedSenders: 2 },
        dispatch: { decision: 'DENY', reason: 'DISPATCH_DISABLED' },
      });
      expect(count).toHaveBeenCalledWith({
        where: {
          tenantId: user.tenantId,
          type: 'WHATSAPP',
          healthStatus: 'CONNECTED',
          externalId: { not: null },
        },
      });
    },
  );
});
