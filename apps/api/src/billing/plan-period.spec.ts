import { addPlanMonths } from './plan-period';

describe('subscription calendar months in Lima', () => {
  it.each([
    ['2026-12-02T15:00:00.000Z', 12, '2027-12-02T15:00:00.000Z'],
    ['2024-02-29T15:00:00.000Z', 12, '2025-02-28T15:00:00.000Z'],
    ['2027-01-31T15:10:11.123Z', 1, '2027-02-28T15:10:11.123Z'],
    ['2027-01-31T15:10:11.123Z', 3, '2027-04-30T15:10:11.123Z'],
    ['2027-01-31T15:10:11.123Z', 6, '2027-07-31T15:10:11.123Z'],
    ['2027-02-01T03:00:00.000Z', 1, '2027-03-01T03:00:00.000Z'],
  ])('adds to %s for %i months and expires at %s', (start, months, end) => {
    expect(addPlanMonths(new Date(start), months).toISOString()).toBe(end);
  });
});
