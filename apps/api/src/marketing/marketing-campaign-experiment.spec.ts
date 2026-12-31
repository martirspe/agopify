import {
  campaignExperimentSnapshot,
  previewCampaignExperiment,
} from './marketing-campaign-experiment';

describe('campaign experiment previews', () => {
  it('keeps a recipient in the same group across sample changes and counts each only once', () => {
    const recipients = Array.from(
      { length: 1000 },
      (_, index) => `recipient-${index}`,
    );
    const preview = (sample: string[], control = 20) =>
      previewCampaignExperiment('tenant', 'campaign', sample, control);
    const result = preview(recipients);
    expect(preview([...recipients].reverse().concat(recipients))).toEqual(
      result,
    );
    expect(result.sampleSize).toBe(1000);
    const totals = { A: 0, B: 0, CONTROL: 0 };
    for (const recipient of recipients) {
      const { counts } = preview([recipient]);
      expect(counts.A + counts.B + counts.CONTROL).toBe(1);
      totals.A += counts.A;
      totals.B += counts.B;
      totals.CONTROL += counts.CONTROL;
    }
    expect(totals).toEqual(result.counts);
    expect(totals.CONTROL).toBeGreaterThan(0);
    expect(totals.A).toBeGreaterThan(0);
    expect(totals.B).toBeGreaterThan(0);
    expect(preview(recipients, 0).counts.CONTROL).toBe(0);
  });

  it('keeps observed results unavailable even for a large simulated sample', () => {
    const campaign: Parameters<typeof campaignExperimentSnapshot>[0] = {
      id: 'campaign',
      tenantId: 'tenant',
      objective: 'GENERATE_SALES',
      templateId: 'template-a',
      experimentTemplateId: 'template-b',
      experimentControlPercent: 20,
      experimentDurationDays: 7,
      experimentPrimaryMetric: 'CONVERSIONS',
      experimentSecondaryMetric: null,
    };
    const snapshot = campaignExperimentSnapshot(
      campaign,
      Array.from({ length: 1000 }, (_, index) => `recipient-${index}`),
      new Date('2026-12-29T15:00:00Z'),
    );

    expect(snapshot?.sampleSize).toBe(1000);
    expect(snapshot?.measurement).toMatchObject({
      startsAt: '2026-12-29T15:00:00.000Z',
      endsAt: '2027-01-05T15:00:00.000Z',
      observed: null,
      evidenceStatus: 'NO_VERIFIED_EXPOSURES',
    });
  });
});
