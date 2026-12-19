import type { MealItem } from './types';

/** Below this confidence the app asks the user instead of accepting the estimate. */
export const LOW_CONFIDENCE = 0.6;

/** Meals above these totals need an explicit second confirmation. */
export const CARB_CAP_GRAMS = { default: 150, kid: 100 } as const;

const round1 = (n: number) => Math.round(n * 10) / 10;

export function carbsFor(grams: number, carbsPer100g: number): number {
  if (!(grams >= 0) || !(carbsPer100g >= 0)) return 0;
  return round1((grams * carbsPer100g) / 100);
}

export interface CarbSummary {
  total: number;
  low: number;
  high: number;
  /** Lowest item confidence, 1 when there are no items. */
  confidence: number;
  itemsNeedingReview: string[];
}

export function summarize(items: Pick<MealItem, 'id' | 'grams' | 'gramsLow' | 'gramsHigh' | 'carbsPer100g' | 'confidence'>[]): CarbSummary {
  let total = 0;
  let low = 0;
  let high = 0;
  let confidence = 1;
  const itemsNeedingReview: string[] = [];
  for (const it of items) {
    const gLow = Math.min(it.gramsLow, it.grams);
    const gHigh = Math.max(it.gramsHigh, it.grams);
    total += carbsFor(it.grams, it.carbsPer100g);
    low += carbsFor(gLow, it.carbsPer100g);
    high += carbsFor(gHigh, it.carbsPer100g);
    confidence = Math.min(confidence, it.confidence);
    if (it.confidence < LOW_CONFIDENCE) itemsNeedingReview.push(it.id);
  }
  return { total: round1(total), low: round1(low), high: round1(high), confidence, itemsNeedingReview };
}

/** A range is shown unless it collapses to a single value after rounding to whole grams. */
export function formatCarbRange(low: number, high: number): string | null {
  const l = Math.round(low);
  const h = Math.round(high);
  return l === h ? null : `${l}–${h}`;
}

export function exceedsCap(totalHigh: number, isKid: boolean): boolean {
  return totalHigh > (isKid ? CARB_CAP_GRAMS.kid : CARB_CAP_GRAMS.default);
}

/** Default estimate range around a typed weight: ±15% for eyeballed portions, 0 when weighed. */
export function defaultRange(grams: number, weighed: boolean): { low: number; high: number } {
  if (weighed) return { low: grams, high: grams };
  return { low: Math.round(grams * 0.85), high: Math.round(grams * 1.15) };
}
