import type { MarketingExperimentMetric, Prisma } from '@prisma/client';
import { campaignExperimentObservations } from './marketing-campaign-observations';

const band = {
  hour: 8,
  sampleSize: 30,
  days: 2,
  outcomes: 8,
  secondaryOutcomes: 6,
  coveredReferences: 30,
  netCents: 2_400,
  currency: 'PEN',
  mixedCurrencies: false,
};

async function report(
  timingBands: (typeof band)[],
  primaryMetric: MarketingExperimentMetric = 'CONVERSIONS',
  now = new Date('2026-12-08T00:00:00Z'),
) {
  const db = {
    $queryRaw: jest
      .fn()
      .mockResolvedValue([{ group: 'A', timeZone: 'UTC', timingBands }]),
  } as unknown as Prisma.TransactionClient;
  const result = await campaignExperimentObservations(
    db,
    { tenantId: 'tenant', campaignId: 'campaign', revision: 1 },
    {
      senderId: 'sender',
      startsAt: new Date('2026-12-01T00:00:00Z'),
      endsAt: new Date('2026-12-08T00:00:00Z'),
      controlPercent: 20,
      primaryMetric,
      secondaryMetric: null,
      timeZone: 'UTC',
    },
    now,
  );
  return result.timing.groups;
}

describe('segment reporting', () => {
  it('requires a closed window and sufficient evidence for the selected metrics', async () => {
    const db = {
      $queryRaw: jest.fn().mockResolvedValue([
        { segment: 'returning', assigned: 35, exposed: 32, attributable: 29 },
        {
          segment: 'first_purchase',
          assigned: 30,
          exposed: 30,
          attributable: 30,
          replies: 0,
          buttonInteractions: 0,
          conversions: 0,
          revenue: [],
        },
        { segment: 'unknown', assigned: 7 },
      ]),
    } as unknown as Prisma.TransactionClient;
    const read = (now: Date) =>
      campaignExperimentObservations(
        db,
        { tenantId: 'tenant', campaignId: 'campaign', revision: 3 },
        {
          senderId: 'sender',
          startsAt: new Date('2026-01-01'),
          endsAt: new Date('2026-01-08'),
          controlPercent: 0,
          primaryMetric: 'REPLIES',
          secondaryMetric: 'CONVERSIONS',
          timeZone: 'UTC',
        },
        now,
      );
    const open = await read(new Date('2026-01-07'));
    expect(open.segments.every((segment) => segment.observed === null)).toBe(
      true,
    );
    const closed = await read(new Date('2026-01-08'));
    expect(closed.unclassifiedAssignments).toBe(7);
    expect(closed.segments).toMatchObject([
      {
        segment: 'first_purchase',
        sampleSize: 30,
        observed: { conversions: 0 },
      },
      { segment: 'returning', sampleSize: 29, observed: null },
    ]);
  });
});

describe('experiment timing recommendations', () => {
  it('suggests a retest only for matched bands with sufficient evidence and no secondary decline', async () => {
    const compare = async (other: typeof band) => {
      const db = {
        $queryRaw: jest.fn().mockResolvedValue([
          { group: 'A', timingBands: [band] },
          { group: 'B', timingBands: [other] },
        ]),
      } as unknown as Prisma.TransactionClient;
      const result = await campaignExperimentObservations(
        db,
        { tenantId: 'tenant', campaignId: 'campaign', revision: 1 },
        {
          senderId: 'sender',
          startsAt: new Date('2026-01-01'),
          endsAt: new Date('2026-01-08'),
          controlPercent: 0,
          primaryMetric: 'REPLIES',
          secondaryMetric: 'CONVERSIONS',
          timeZone: 'UTC',
        },
        new Date('2026-01-09'),
      );
      return result.timing.comparisons;
    };
    const other = { ...band, outcomes: 5 };
    expect(await compare(other)).toMatchObject([
      { suggestedVariant: 'A', startHour: 8 },
    ]);
    expect(await compare({ ...other, secondaryOutcomes: 7 })).toMatchObject([
      { suggestedVariant: null },
    ]);
    expect(await compare({ ...other, coveredReferences: 29 })).toEqual([]);
    expect(await compare({ ...other, hour: 12 })).toEqual([]);
    expect(await compare({ ...other, sampleSize: 29 })).toEqual([]);
    expect(await compare(band)).toEqual([]);
  });

  it('requires two mature bands with 30 evaluable exposures and two dates each', async () => {
    await expect(
      report([
        band,
        { ...band, hour: 12, days: 1 },
        {
          ...band,
          hour: 16,
          sampleSize: 29,
        },
      ]),
    ).resolves.toEqual([
      { group: 'A', status: 'INSUFFICIENT_SAMPLE' },
      { group: 'B', status: 'INSUFFICIENT_SAMPLE' },
    ]);
    await expect(
      report(
        [band, { ...band, hour: 12 }],
        'REPLIES',
        new Date('2026-12-07T00:00:00Z'),
      ),
    ).resolves.toEqual([
      { group: 'A', status: 'WINDOW_OPEN' },
      { group: 'B', status: 'WINDOW_OPEN' },
    ]);
  });

  it('compares per-exposure scores and withholds ties or fewer than five outcomes', async () => {
    const moreOutcomes = { ...band, hour: 12, sampleSize: 60, outcomes: 12 };
    await expect(report([band, moreOutcomes])).resolves.toContainEqual(
      expect.objectContaining({
        group: 'A',
        startHour: 8,
        status: 'RECOMMENDED',
      }),
    );
    await expect(
      report([band, { ...moreOutcomes, outcomes: 16 }]),
    ).resolves.toContainEqual({ group: 'A', status: 'NO_CLEAR_LEADER' });
    await expect(
      report([
        { ...band, outcomes: 4 },
        { ...moreOutcomes, outcomes: 2 },
      ]),
    ).resolves.toContainEqual({ group: 'A', status: 'NO_CLEAR_LEADER' });
  });

  it('compares net revenue per exposure only when bands share a currency', async () => {
    const lowerRevenue = { ...band, hour: 12, outcomes: 15, netCents: 1_200 };
    await expect(
      report([band, lowerRevenue], 'NET_REVENUE'),
    ).resolves.toContainEqual(
      expect.objectContaining({
        group: 'A',
        startHour: 8,
        score: 80,
        currency: 'PEN',
      }),
    );
    await expect(
      report([band, { ...lowerRevenue, currency: 'USD' }], 'NET_REVENUE'),
    ).resolves.toContainEqual({ group: 'A', status: 'MIXED_CURRENCIES' });
  });
});
