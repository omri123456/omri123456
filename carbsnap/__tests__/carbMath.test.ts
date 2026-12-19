import { carbsFor, defaultRange, exceedsCap, formatCarbRange, summarize } from '../src/domain/carbMath';

const item = (o: Partial<{ id: string; grams: number; gramsLow: number; gramsHigh: number; carbsPer100g: number; confidence: number }>) => ({
  id: 'a', grams: 100, gramsLow: 100, gramsHigh: 100, carbsPer100g: 30, confidence: 1, ...o,
});

describe('carbsFor', () => {
  it('scales carbs per 100 g', () => {
    expect(carbsFor(150, 28)).toBe(42);
    expect(carbsFor(33, 10)).toBe(3.3);
  });
  it('returns 0 for invalid input', () => {
    expect(carbsFor(-5, 20)).toBe(0);
    expect(carbsFor(NaN, 20)).toBe(0);
    expect(carbsFor(100, -1)).toBe(0);
  });
});

describe('summarize', () => {
  it('sums totals and ranges', () => {
    const s = summarize([
      item({ id: 'rice', grams: 150, gramsLow: 120, gramsHigh: 180, carbsPer100g: 28 }),
      item({ id: 'bread', grams: 50, gramsLow: 50, gramsHigh: 50, carbsPer100g: 50 }),
    ]);
    expect(s.total).toBe(67);
    expect(s.low).toBe(58.6);
    expect(s.high).toBe(75.4);
    expect(s.confidence).toBe(1);
    expect(s.itemsNeedingReview).toEqual([]);
  });
  it('keeps the estimate inside its range even if the range was entered backwards', () => {
    const s = summarize([item({ grams: 100, gramsLow: 120, gramsHigh: 80 })]);
    expect(s.low).toBeLessThanOrEqual(s.total);
    expect(s.high).toBeGreaterThanOrEqual(s.total);
  });
  it('flags low-confidence items for review', () => {
    const s = summarize([item({ id: 'x', confidence: 0.4 }), item({ id: 'y', confidence: 0.9 })]);
    expect(s.itemsNeedingReview).toEqual(['x']);
    expect(s.confidence).toBe(0.4);
  });
  it('handles an empty meal', () => {
    expect(summarize([])).toEqual({ total: 0, low: 0, high: 0, confidence: 1, itemsNeedingReview: [] });
  });
});

describe('ranges and caps', () => {
  it('formats a range only when it is not a single number', () => {
    expect(formatCarbRange(45.2, 60.4)).toBe('45–60');
    expect(formatCarbRange(30.2, 29.8)).toBeNull();
  });
  it('uses a lower cap for kids', () => {
    expect(exceedsCap(120, true)).toBe(true);
    expect(exceedsCap(120, false)).toBe(false);
    expect(exceedsCap(151, false)).toBe(true);
  });
  it('gives eyeballed portions a ±15% range and weighed ones none', () => {
    expect(defaultRange(200, false)).toEqual({ low: 170, high: 230 });
    expect(defaultRange(200, true)).toEqual({ low: 200, high: 200 });
  });
});
