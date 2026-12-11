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
const SIGNAL_LIFETIME_WINDOWS: Record<BuyingSignal, number> = {
  PRODUCT_INTEREST: 1,
  PRODUCT_SELECTED: 2,
  CHECKOUT: 3,
  PURCHASE_REQUEST: 2,
  ORDER_CREATED: Infinity,
};

export function replayScore(
  events: ScoringEvent[],
  policy: ScoringPolicy,
  recency?: { asOf: Date; protectCheckout: boolean },
): Array<{ id: string; previousScore: number; score: number; points: number }> {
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
        const signal = event.signal as BuyingSignal;
        const lifetime = SIGNAL_LIFETIME_WINDOWS[signal] * windowMs;
        const age = recency ? Math.max(0, recency.asOf.getTime() - now) : 0;
        const retained = signal === 'CHECKOUT' && recency?.protectCheckout
          ? 1
          : Math.max(0, 1 - age / lifetime);
        score = Math.min(100, score + Math.round(policy.weights[signal] * retained));
        lastBySignal.set(event.signal, now);
      }
    }
    return { id: event.id, previousScore, score, points: score - previousScore };
  });
}

export const OPPORTUNITY_STATUSES = ['OPEN', 'WON', 'LOST', 'ABANDONED'] as const;
export type OpportunityStatus = (typeof OPPORTUNITY_STATUSES)[number];
export const WON_ORDER_STATUSES: readonly string[] = ['PAID', 'FULFILLING', 'SHIPPED', 'COMPLETED'];

export function commercialDimensions(
  state: SalesState,
  conversation: { agentEnabled: boolean; markedUnattended: boolean; status: string },
  orders: { paidCount: number; currentStatus?: string },
) {
  const complaint = state.handoffReason === 'complaint' || state.intents.includes('complaint');
  const won = WON_ORDER_STATUSES.includes(orders.currentStatus ?? '');
  return {
    stage: state.stage,
    opportunityStatus: won ? 'WON' : state.stage === 'LOST' || orders.currentStatus === 'CANCELLED'
      ? 'LOST' : conversation.status === 'CLOSED' && !orders.currentStatus ? 'ABANDONED' : 'OPEN',
    customerLifecycle: orders.paidCount > 1 ? 'RETURNING' : orders.paidCount === 1 ? 'NEW' : 'PROSPECT',
    sentiment: complaint ? 'NEGATIVE' : 'UNKNOWN',
    priority: complaint ? 'URGENT' : conversation.markedUnattended || state.stage === 'HUMAN_HANDOFF' ? 'HIGH' : 'NORMAL',
    assignment: !conversation.agentEnabled ? 'HUMAN' : state.stage === 'HUMAN_HANDOFF' ? 'TEAM' : 'AGO',
  };
}
