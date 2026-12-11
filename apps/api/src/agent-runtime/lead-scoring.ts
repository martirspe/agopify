import type { SalesState } from './sales-state';

export const LEAD_SCORING_VERSION = 1;

export type BuyingSignal = 'PRODUCT_INTEREST' | 'PRODUCT_SELECTED' | 'CHECKOUT' | 'PURCHASE_REQUEST' | 'ORDER_CREATED';

const POINTS: Record<BuyingSignal, number> = {
  PRODUCT_INTEREST: 5,
  PRODUCT_SELECTED: 15,
  CHECKOUT: 10,
  PURCHASE_REQUEST: 30,
  ORDER_CREATED: 25,
};

/** Only observed commercial progress is scored. A repeated signal has no new weight. */
export function buyingSignals(state: SalesState, explicitPurchase = false): BuyingSignal[] {
  const signals: BuyingSignal[] = [];
  if (state.discussedProductIds.length || state.recommendedProductIds.length) signals.push('PRODUCT_INTEREST');
  if (state.selectedProduct || state.pendingLines.length) signals.push('PRODUCT_SELECTED');
  if (state.stage === 'CHECKOUT' || state.stage === 'PAYMENT_PENDING' || state.stage === 'WON') signals.push('CHECKOUT');
  if (explicitPurchase && (state.selectedProduct || state.pendingLines.length)) signals.push('PURCHASE_REQUEST');
  if (state.orderId) signals.push('ORDER_CREATED');
  return signals;
}

export function signalPoints(signal: BuyingSignal): number { return POINTS[signal]; }

export function leadTemperature(score: number): string {
  if (score >= 80) return 'READY_TO_BUY';
  if (score >= 60) return 'HOT';
  if (score >= 40) return 'INTERESTED';
  if (score >= 20) return 'WARM';
  return score > 0 ? 'COLD' : 'UNQUALIFIED';
}
