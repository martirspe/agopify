import { initialSalesState } from './sales-state';
import { buyingSignals, leadTemperature, signalPoints } from './lead-scoring';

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
});
