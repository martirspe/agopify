import type { SalesState } from './sales-state';

export const LEAD_SCORING_VERSION = 1;
export type BuyingSignal = 'PRODUCT_INTEREST' | 'PRODUCT_SELECTED' | 'CHECKOUT' | 'PURCHASE_REQUEST' | 'ORDER_CREATED';
export const DEFAULT_SIGNAL_POINTS: Record<BuyingSignal, number> = {
  PRODUCT_INTEREST: 5, PRODUCT_SELECTED: 15, CHECKOUT: 10,
  PURCHASE_REQUEST: 30, ORDER_CREATED: 25,
};
export const BUYING_SIGNALS = Object.keys(DEFAULT_SIGNAL_POINTS) as BuyingSignal[];
export function buyingSignals(state: SalesState, explicitPurchase = false): BuyingSignal[] {
  const signals: BuyingSignal[] = [];
  if (state.discussedProductIds.length || state.recommendedProductIds.length) signals.push('PRODUCT_INTEREST');
  if (state.selectedProduct || state.pendingLines.length) signals.push('PRODUCT_SELECTED');
  if (state.stage === 'CHECKOUT' || state.stage === 'PAYMENT_PENDING' || state.stage === 'WON') signals.push('CHECKOUT');
  if (explicitPurchase && (state.selectedProduct || state.pendingLines.length)) signals.push('PURCHASE_REQUEST');
  if (state.orderId) signals.push('ORDER_CREATED');
  return signals;
}
export function signalPoints(signal: BuyingSignal): number { return DEFAULT_SIGNAL_POINTS[signal]; }
export function leadTemperature(score: number): string {
  if (score >= 80) return 'READY_TO_BUY';
  if (score >= 60) return 'HOT';
  if (score >= 40) return 'INTERESTED';
  if (score >= 20) return 'WARM';
  return score > 0 ? 'COLD' : 'UNQUALIFIED';
}
export type ScoringEvent = { id: string; signal: string; source: string; points: number; inputPoints?: number | null; createdAt: Date };
export type ScoringPolicy = { weights: Record<BuyingSignal, number>; windowDays: number; version: number };
export function replayScore(events: ScoringEvent[], policy: ScoringPolicy): Array<{ id: string; previousScore: number; score: number; points: number }> {
  const lastBySignal = new Map<string, number>();
  const windowMs = policy.windowDays * 86_400_000;
  let score = 0;
  return [...events].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id)).map((event) => {
    const previousScore = score;
    if (event.source === 'MANUAL') {
      score = Math.max(0, Math.min(100, score + (event.inputPoints ?? event.points)));
    } else if (BUYING_SIGNALS.includes(event.signal as BuyingSignal)) {
      const last = lastBySignal.get(event.signal);
      const now = event.createdAt.getTime();
      if (last === undefined || now - last >= windowMs) {
        score = Math.max(0, Math.min(100, score + policy.weights[event.signal as BuyingSignal]));
        lastBySignal.set(event.signal, now);
      }
    }
    return { id: event.id, previousScore, score, points: score - previousScore };
  });
}
