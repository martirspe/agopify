import { describe, expect, it } from 'vitest';
import { experimentSampleSize } from './experiment-sample-size';

describe('prospective experiment sample size', () => {
  it('plans binary outcomes using the larger sample of the feasible directions', () => {
    expect(experimentSampleSize(false, 10, 5)).toBe(686);
    expect(experimentSampleSize(false, 50, 5)).toBeGreaterThan(686);
    expect(experimentSampleSize(false, 10, 2)).toBeGreaterThan(686);
    expect(experimentSampleSize(false, 50, 60)).toBeNull();
  });

  it('uses revenue dispersion and effect in the same units with a minimum floor', () => {
    expect(experimentSampleSize(true, 20, 5)).toBe(252);
    expect(experimentSampleSize(true, 2000, 500)).toBe(252);
    expect(experimentSampleSize(true, 20, 100)).toBe(30);
    expect(experimentSampleSize(true, null, 5)).toBeNull();
    expect(experimentSampleSize(true, Infinity, 1)).toBeNull();
  });
});
