// Normal approximation for two equally sized independent groups, two-sided
// alpha 0.05 and power 0.80.
export function experimentSampleSize(
  monetary: boolean,
  baseline: number | null,
  effect: number | null,
): number | null {
  if (
    baseline === null || effect === null ||
    !Number.isFinite(baseline) || !Number.isFinite(effect) ||
    baseline <= 0 || effect <= 0
  ) return null;

  let estimate: number;
  if (monetary) {
    estimate = 2 * ((1.96 + 0.842) * baseline / effect) ** 2;
  } else {
    // Plan for the absolute difference entered, with the larger plausible
    // sample when both an increase and a decrease are possible.
    if (baseline >= 100 || effect >= 100) return null;
    const rate = baseline / 100;
    const difference = effect / 100;
    const alternatives = [rate - difference, rate + difference].filter(
      (value) => value > 0 && value < 1,
    );
    if (!alternatives.length) return null;
    estimate = Math.max(...alternatives.map((alternative) => {
      const pooled = (rate + alternative) / 2;
      const pooledDeviation = Math.sqrt(2 * pooled * (1 - pooled));
      const independentDeviation = Math.sqrt(rate * (1 - rate) + alternative * (1 - alternative));
      return ((1.96 * pooledDeviation + 0.842 * independentDeviation) / difference) ** 2;
    }));
  }
  const perVariant = Math.max(30, Math.ceil(estimate));
  return Number.isSafeInteger(perVariant) ? perVariant : null;
}
