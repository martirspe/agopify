import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PlanLimitsService } from '../src/billing/plan-limits.service';
import { MarketingService } from '../src/marketing/marketing.service';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Marketing overview (isolated PostgreSQL)', () => {
  const prisma = new PrismaService();
  const marketing = new MarketingService(prisma, new PlanLimitsService(prisma));

  beforeAll(async () => {
    const [database] = await prisma.$queryRaw<
      { name: string }[]
    >`SELECT current_database() AS name`;
    expect(database.name).toBe('agopify_test');
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('excludes disconnected numbers and numbers of other tenants', async () => {
    const slugs = [`marketing-${randomUUID()}`, `marketing-${randomUUID()}`];
    try {
      const [a, b] = await Promise.all(
        slugs.map((slug) =>
          prisma.tenant.create({
            data: { name: slug, slug, planTier: 'GROW', planTrial: false },
          }),
        ),
      );
      await prisma.channel.createMany({
        data: [
          {
            tenantId: a.id,
            type: 'WHATSAPP',
            healthStatus: 'CONNECTED',
            externalId: randomUUID(),
          },
          {
            tenantId: a.id,
            type: 'WHATSAPP',
            healthStatus: 'DISCONNECTED',
            externalId: randomUUID(),
          },
          { tenantId: a.id, type: 'WHATSAPP', healthStatus: 'CONNECTED' },
          {
            tenantId: a.id,
            type: 'INSTAGRAM',
            healthStatus: 'CONNECTED',
            externalId: randomUUID(),
          },
          {
            tenantId: b.id,
            type: 'WHATSAPP',
            healthStatus: 'CONNECTED',
            externalId: randomUUID(),
          },
          {
            tenantId: b.id,
            type: 'WHATSAPP',
            healthStatus: 'CONNECTED',
            externalId: randomUUID(),
          },
        ],
      });
      await expect(marketing.overview(a.id)).resolves.toMatchObject({
        whatsapp: { connectedSenders: 1 },
        dispatch: { decision: 'DENY' },
      });
      await expect(marketing.overview(b.id)).resolves.toMatchObject({
        whatsapp: { connectedSenders: 2 },
        dispatch: { decision: 'DENY' },
      });
      const sender = await prisma.channel.findFirstOrThrow({
        where: { tenantId: a.id, type: 'WHATSAPP' },
      });
      const instagram = await prisma.channel.findFirstOrThrow({
        where: { tenantId: a.id, type: 'INSTAGRAM' },
      });
      await expect(marketing.messageMetrics(b.id, sender.id)).rejects.toThrow(
        NotFoundException,
      );
      await expect(
        marketing.messageMetrics(a.id, instagram.id),
      ).rejects.toThrow(NotFoundException);
      await prisma.tenant.update({
        where: { id: a.id },
        data: { planTier: 'START' },
      });
      await expect(marketing.overview(a.id)).resolves.toEqual({
        enabled: false,
        reason: 'PLAN_REQUIRED',
      });
      await expect(marketing.messageMetrics(a.id, sender.id)).rejects.toThrow(
        ForbiddenException,
      );
      await expect(marketing.dashboard(a.id)).rejects.toThrow(
        ForbiddenException,
      );
      await expect(marketing.dashboard(b.id)).resolves.toMatchObject({
        totals: [],
        items: [],
        simulations: { completed: 0, blocked: 0, matches: 0 },
      });
    } finally {
      await prisma.tenant.deleteMany({ where: { slug: { in: slugs } } });
    }
  });
});
