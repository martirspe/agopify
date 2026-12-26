import { simulateCampaignCost } from './marketing-campaign-cost';

describe('Synthetic campaign costs', () => {
  it('keeps exact cent amounts and accepts a budget equal to the estimate', () => {
    expect(simulateCampaignCost(3, 75)).toEqual({
      source: 'SYNTHETIC',
      currency: 'PEN',
      estimate: {
        rateId: 'WHATSAPP_MARKETING_PEN_TEST_V1',
        recipients: 3,
        unitCents: 25,
        totalCents: 75,
      },
      budgetCents: 75,
      remainingCents: 0,
      exceedsBudget: false,
    });
  });

  it('treats a zero budget as a cap rather than an absent budget', () => {
    expect(simulateCampaignCost(1, 0)).toMatchObject({
      exceedsBudget: true,
      remainingCents: -25,
    });
    expect(simulateCampaignCost(0, 0)).toMatchObject({
      exceedsBudget: false,
      remainingCents: 0,
      estimate: { totalCents: 0 },
    });
  });

  it('distinguishes estimates without a budget from an unavailable estimate', () => {
    expect(simulateCampaignCost(2, null)).toMatchObject({
      exceedsBudget: false,
      remainingCents: null,
      estimate: { totalCents: 50 },
    });
    expect(simulateCampaignCost(null, 50)).toMatchObject({
      budgetCents: 50,
      estimate: null,
      remainingCents: null,
      exceedsBudget: false,
    });
  });
});
