import { initialSalesState } from './sales-state';
import { buyingSignals, leadTemperature, replayScore, signalPoints, DEFAULT_SIGNAL_POINTS } from './lead-scoring';

describe('lead scoring rules', () => {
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
