// Fixture for local WhatsApp Marketing simulations. The amount has no billing meaning.
const syntheticRate = {
  id: 'WHATSAPP_MARKETING_PEN_TEST_V1',
  currency: 'PEN',
  unitCents: 25,
} as const;

export function simulateCampaignCost(
  eligibleRecipients: number | null,
  budgetCents: number | null,
) {
  const estimate =
    eligibleRecipients === null
      ? null
      : {
          rateId: syntheticRate.id,
          unitCents: syntheticRate.unitCents,
          recipients: eligibleRecipients,
          totalCents: eligibleRecipients * syntheticRate.unitCents,
        };
  const remainingCents =
    budgetCents === null || !estimate
      ? null
      : budgetCents - estimate.totalCents;
  return {
    source: 'SYNTHETIC' as const,
    currency: syntheticRate.currency,
    budgetCents,
    estimate,
    remainingCents,
    exceedsBudget: remainingCents !== null && remainingCents < 0,
  };
}
