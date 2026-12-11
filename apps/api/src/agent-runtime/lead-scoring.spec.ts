import { initialSalesState } from './sales-state';
import { commercialDimensions } from './lead-scoring';
import { buyingSignals, leadTemperature, replayScore, signalPoints, DEFAULT_SIGNAL_POINTS } from './lead-scoring';

describe('lead scoring rules', () => {
  it('ages interest first and preserves a checkout with an unpaid order', () => {
    const events = ['PRODUCT_INTEREST', 'CHECKOUT', 'ORDER_CREATED'].map((signal, index) => ({
      id: String(index), signal, source: 'AGENT', points: 0, createdAt: new Date(0),
    }));
    const policy = { weights: DEFAULT_SIGNAL_POINTS, windowDays: 30, version: 1 };
    const asOf = new Date(45 * 86_400_000);
    expect(replayScore(events, policy, { asOf, protectCheckout: false }).map((event) => event.points)).toEqual([0, 5, 25]);
    expect(replayScore(events, policy, { asOf, protectCheckout: true }).map((event) => event.points)).toEqual([0, 10, 25]);
    expect(replayScore(events, policy).at(-1)?.score).toBe(40);
  });

  it('keeps a complaint urgent independently of purchase status and history', () => {
    const state = { ...initialSalesState(), stage: 'HUMAN_HANDOFF' as const, handoffReason: 'complaint' };
    expect(commercialDimensions(state, { status: 'OPEN', agentEnabled: false, markedUnattended: false }, { paidCount: 2 }))
      .toEqual({ stage: 'HUMAN_HANDOFF', opportunityStatus: 'OPEN', customerLifecycle: 'RETURNING',
        sentiment: 'NEGATIVE', priority: 'URGENT', assignment: 'HUMAN' });
  });
  it('scores observed progress without inferring intent from a greeting or objection', () => {
    const state = initialSalesState();
    expect(buyingSignals(state)).toEqual([]);
    state.intent = 'price_objection';
    expect(buyingSignals(state)).toEqual([]);
    state.selectedProduct = { productId: 'product-1' };
    state.intent = 'purchase';
    expect(buyingSignals(state)).toEqual(['PRODUCT_SELECTED']);
    expect(buyingSignals(state, true)).toEqual(['PRODUCT_SELECTED', 'PURCHASE_REQUEST']);
    expect(signalPoints('PURCHASE_REQUEST')).toBe(30);
  });

  it('uses bounded, nonprobabilistic temperature bands', () => {
    expect(leadTemperature(0)).toBe('UNQUALIFIED');
    expect(leadTemperature(20)).toBe('WARM');
    expect(leadTemperature(80)).toBe('READY_TO_BUY');
  });

  it('replays signal windows and corrections with stable input points', () => {
    const day = 86_400_000;
    const events = [
      { id: '1', signal: 'PRODUCT_SELECTED', source: 'AGENT', points: 0, createdAt: new Date(0) },
      { id: '2', signal: 'PRODUCT_SELECTED', source: 'AGENT', points: 0, createdAt: new Date(day) },
      { id: '3', signal: 'MANUAL_CORRECTION', source: 'MANUAL', points: 0, inputPoints: -8, createdAt: new Date(day * 2) },
      { id: '4', signal: 'PRODUCT_SELECTED', source: 'AGENT', points: 0, createdAt: new Date(day * 31) },
    ];
    const policy = { weights: DEFAULT_SIGNAL_POINTS, windowDays: 30, version: 1 };
    expect(replayScore(events, policy).map((event) => event.score)).toEqual([15, 15, 7, 22]);
    expect(replayScore(events, { ...policy, weights: { ...DEFAULT_SIGNAL_POINTS, PRODUCT_SELECTED: 20 }, version: 2 })
      .map((event) => event.score)).toEqual([20, 20, 12, 32]);
    expect(replayScore(events, policy)).toEqual(replayScore(events, policy));
  });
});
