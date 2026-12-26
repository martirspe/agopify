import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { CustomersService } from '../src/customers/customers.service';
import { PrismaService } from '../src/prisma/prisma.service';

const benchmark =
  process.env.RUN_CRM_PROFILE_BENCHMARK === '1' ? describe : describe.skip;

benchmark('CRM profile grouping at volume', () => {
  const prisma = new PrismaService();
  const customers = new CustomersService(prisma);

  beforeAll(async () => {
    const [database] = await prisma.$queryRaw<
      { name: string }[]
    >`SELECT current_database() AS name`;
    expect(database.name).toBe('agopify_test');
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('measures two isolated tenants and validates cross-page aggregation', async () => {
    const slug = randomUUID();
    const createdAt = new Date('2026-01-01T00:00:00Z');
    const loadSizes = [5000, 15000];

    const tenants: { tenantId: string; size: number }[] = [];
    try {
      for (const size of loadSizes) {
        const tenant = await prisma.tenant.create({
          data: { slug: slug + '-' + size, name: 'CRM synthetic benchmark' },
        });
        const tenantId = tenant.id;
        tenants.push({ tenantId, size });
        const [wa, ig] = await Promise.all([
          prisma.channel.create({ data: { tenantId, type: 'WHATSAPP' } }),
          prisma.channel.create({ data: { tenantId, type: 'INSTAGRAM' } }),
        ]);
        for (let start = 0; start < size; start += 500) {
          const contacts = Array.from(
            { length: Math.min(500, size - start) },
            (_, index) => {
              const prefix = tenantId + '-' + (start + index);
              return {
                prefix,
                whatsappId: prefix + '-wa',
                instagramId: prefix + '-ig',
              };
            },
          );
          await prisma.conversation.createMany({
            data: contacts.flatMap(({ whatsappId, instagramId }) => [
              {
                id: whatsappId,
                tenantId,
                channelId: wa.id,
                createdAt,
                contactName: 'Synthetic contact',
              },
              { id: instagramId, tenantId, channelId: ig.id, createdAt },
            ]),
          });
          await prisma.customerIdentityLink.createMany({
            data: contacts.map(({ prefix, whatsappId, instagramId }) => ({
              tenantId,
              whatsappId,
              instagramId,
              codeHash: prefix,
              createdBy: 'fixture',
              createdAt,
              expiresAt: new Date('2030-01-01'),
              whatsappConfirmedAt: createdAt,
              instagramConfirmedAt: createdAt,
            })),
          });
          await prisma.order.createMany({
            data: contacts.flatMap(({ whatsappId, instagramId }) =>
              [whatsappId, instagramId].map((conversationId) => ({
                id: conversationId + '-order',
                tenantId,
                conversationId,
                status: 'PAID',
                totalCents: 100,
                createdAt,
              })),
            ),
          });
          await prisma.manualCustomer.createMany({
            data: contacts.map(({ prefix }) => ({
              id: prefix + '-manual',
              tenantId,
              name: 'Synthetic manual',
            })),
          });
          await prisma.order.createMany({
            data: contacts.flatMap(({ prefix }) =>
              ['-web-a', '-web-b'].map((suffix) => ({
                id: prefix + suffix,
                tenantId,
                channel: 'WEB',
                status: 'PAID',
                totalCents: 100,
                createdAt,
                customerName: 'Synthetic web',
              })),
            ),
          });
          await prisma.customerOrderLink.createMany({
            data: contacts.map(({ prefix }) => ({
              tenantId,
              firstOrderId: prefix + '-web-a',
              secondOrderId: prefix + '-web-b',
              decision: 'LINKED',
              decidedBy: 'fixture',
            })),
          });
        }
      }
      const measure = async ({ tenantId, size }: (typeof tenants)[number]) => {
        const start = performance.now();
        const profiles = await customers.profiles(tenantId);
        const elapsedMs = Math.round(performance.now() - start);
        expect(profiles).toHaveLength(size * 3);
        expect(new Set(profiles.map((profile) => profile.key)).size).toBe(
          size * 3,
        );
        expect(
          profiles.filter((profile) => profile.paidOrderCount === 2),
        ).toHaveLength(size * 2);
        expect(
          profiles.every((profile) => profile.key.includes(tenantId)),
        ).toBe(true);
        return { profiles: size * 3, elapsedMs };
      };
      if (process.env.RUN_CRM_PROFILE_CONCURRENCY === '1') {
        const scenarios = [
          { name: 'mixed tenants', requests: tenants },
          { name: 'same large tenant', requests: [tenants[1], tenants[1]] },
          { name: 'four mixed requests', requests: [...tenants, ...tenants] },
        ];
        for (const { name, requests } of scenarios) {
          for (let run = 0; run < 3; run++) {
            const start = performance.now();
            const results = await Promise.allSettled(
              requests.map(async (tenant) => {
                const started = performance.now();
                try {
                  return await measure(tenant);
                } catch (error) {
                  if (
                    !(error instanceof Error) ||
                    !('code' in error) ||
                    !['P2028', 'P2024'].includes(String(error.code))
                  )
                    throw error;
                  return {
                    profiles: tenant.size * 3,
                    elapsedMs: Math.round(performance.now() - started),
                    error: String(error.code),
                  };
                }
              }),
            );
            console.info(
              JSON.stringify({
                name,
                run,
                wallMs: Math.round(performance.now() - start),
                rssMiB: Math.round(process.memoryUsage().rss / 2 ** 20),
                results,
              }),
            );
            for (const result of results) {
              if (result.status === 'rejected') throw result.reason;
            }
          }
        }
        console.info(JSON.stringify({ recovery: await measure(tenants[0]) }));
      } else {
        for (const tenant of tenants) {
          const runs = [];
          for (let run = 0; run < 4; run++) {
            const before = process.memoryUsage();
            const sample = await measure(tenant);
            const after = process.memoryUsage();
            runs.push({
              elapsedMs: sample.elapsedMs,
              heapDeltaMiB: Math.round(
                (after.heapUsed - before.heapUsed) / 2 ** 20,
              ),
              rssMiB: Math.round(after.rss / 2 ** 20),
            });
          }
          console.info(
            JSON.stringify({
              size: tenant.size,
              profiles: tenant.size * 3,
              warmup: runs[0],
              samples: runs.slice(1),
            }),
          );
        }
      }
    } finally {
      const tenantIds = tenants.map(({ tenantId }) => tenantId);
      const scoped = { tenantId: { in: tenantIds } };
      await prisma.customerIdentityLink.deleteMany({ where: scoped });
      await prisma.customerOrderLink.deleteMany({ where: scoped });
      await prisma.order.deleteMany({ where: scoped });
      await prisma.conversation.deleteMany({ where: scoped });
      await prisma.tenant.deleteMany({ where: { id: { in: tenantIds } } });
    }
  }, 900000);
});
