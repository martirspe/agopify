import { randomUUID } from 'node:crypto';
import { MetricsService } from '../src/metrics/metrics.service';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Business metrics (isolated PostgreSQL)', () => {
  const prisma = new PrismaService();
  const slug = `metrics-${randomUUID()}`;

  beforeAll(async () => {
    const [database] = await prisma.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
    expect(database.name).toBe('agopify_test');
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('fills zero days, compares equal windows and only counts the selected business', async () => {
    const [tenant, other] = await Promise.all([
      prisma.tenant.create({ data: { name: 'Metrics', slug } }),
      prisma.tenant.create({ data: { name: 'Other', slug: `${slug}-other` } }),
    ]);
    const day = 86_400_000;
    const now = Date.now();
    const limaOffset = 5 * 3_600_000;
    const midnight = Math.floor((now - limaOffset) / day) * day + limaOffset;
    const yesterday = new Date(midnight - 1);
    const previous = new Date(midnight - day * 7);
    const afterCutoff = new Date(now - day * 7 + Math.min(60_000, midnight + day - now - 1));
    try {
      const channel = await prisma.channel.create({ data: { tenantId: tenant.id, type: 'WHATSAPP' } });
      const conversation = await prisma.conversation.create({
        data: { tenantId: tenant.id, channelId: channel.id, createdAt: yesterday, markedUnattended: true },
      });
      await prisma.message.createMany({
        data: [
          { conversationId: conversation.id, body: 'fixture', createdAt: yesterday, direction: 'INBOUND', authorType: 'BUYER' },
          { conversationId: conversation.id, body: 'fixture', createdAt: yesterday, direction: 'OUTBOUND', authorType: 'SALES_AGENT' },
        ],
      });
      await prisma.order.createMany({
        data: [
          { tenantId: tenant.id, conversationId: conversation.id, checkoutKey: `chat:${tenant.id}:${conversation.id}:paid`, createdAt: yesterday, status: 'PAID', totalCents: 1200 },
          { tenantId: tenant.id, conversationId: conversation.id, checkoutKey: `chat:${tenant.id}:${conversation.id}:pending`, createdAt: yesterday, status: 'PENDING_PAYMENT', totalCents: 800 },
          { tenantId: tenant.id, createdAt: yesterday, status: 'PAID', totalCents: 700, currency: 'USD' },
          { tenantId: tenant.id, createdAt: previous, status: 'COMPLETED', totalCents: 500 },
          { tenantId: tenant.id, createdAt: afterCutoff, status: 'PAID', totalCents: 9999 },
          { tenantId: other.id, createdAt: yesterday, status: 'PAID', totalCents: 9999 },
        ],
      });
      const result = await new MetricsService(prisma).summary(tenant.id, 7);
      expect(result).toMatchObject({
        conversations: 1, inboundMessages: 1, agentMessages: 1, unattendedOpen: 1,
        ordersCreated: 3, paidOrders: 2, revenueCents: 1200,
        ago: { ordersCreated: 2, paidOrders: 1, revenueCents: 1200 },
        previous: { ordersCreated: 1, paidOrders: 1, revenueCents: 500 },
      });
      expect(result.daily).toHaveLength(7);
      expect(result.daily.at(-2)).toMatchObject({
        date: new Date(yesterday.getTime() - limaOffset).toISOString().slice(0, 10),
        ordersCreated: 3,
      });
      expect(result.daily.at(-1)).toMatchObject({ ordersCreated: 0, inboundMessages: 0 });
    } finally {
      await prisma.tenant.deleteMany({ where: { id: { in: [tenant.id, other.id] } } });
    }
  });
});
