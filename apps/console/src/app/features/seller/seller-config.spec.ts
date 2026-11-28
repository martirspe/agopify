import { asSellerSection } from './seller-config';

describe('seller sections', () => {
  it('keeps legacy links usable after removing redundant sections', () => {
    expect(asSellerSection('rules')).toBe('profile');
    expect(asSellerSection('personality')).toBe('profile');
    expect(asSellerSection('sales')).toBe('profile');
    expect(asSellerSection('advanced')).toBe('advanced');
  });
});
