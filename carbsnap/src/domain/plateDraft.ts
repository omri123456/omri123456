import { defaultRange, exceedsCap, LOW_CONFIDENCE, summarize } from './carbMath';
import { newId } from './id';
import type { Change } from './talk';
import type { Meal, MealItem } from './types';

/** The meal being talked about, before it is saved. */
export interface PlateDraft {
  title: string;
  items: MealItem[];
  /** Named or seen, but not found in the database, so not counted. */
  unmatched: { id: string; name: string; grams: number }[];
}
export const EMPTY_PLATE: PlateDraft = { title: '', items: [], unmatched: [] };

/** The order the model sees, and the order `Change.item` points into. */
export const plateList = (d: PlateDraft, nameOf: (i: MealItem) => string = (i) => i.nameHe) => [
  ...d.items.map((i) => ({ name: nameOf(i), grams: i.grams })),
  ...d.unmatched.map((u) => ({ name: u.name, grams: u.grams })),
];

/** A weight someone stated. Weighed food has no range. */
export function setGrams(item: MealItem, grams: number, weighed: boolean): MealItem {
  const r = defaultRange(grams, weighed);
  return { ...item, grams, gramsLow: r.low, gramsHigh: r.high, confidence: weighed ? 1 : Math.max(item.confidence, 0.8), editedByUser: true, portionLabel: undefined };
}

/** Applies the changes, then adds the new foods. */
export function changePlate(d: PlateDraft, changes: Change[], added: Partial<PlateDraft>): PlateDraft {
  const at = new Map(changes.map((c) => [c.item, c]));
  const items = d.items.flatMap((it, i) => {
    const c = at.get(i);
    return !c ? [it] : 'remove' in c ? [] : [setGrams(it, c.grams, c.weighed)];
  });
  const unmatched = d.unmatched.flatMap((u, i) => {
    const c = at.get(d.items.length + i);
    return !c ? [u] : 'remove' in c ? [] : [{ ...u, grams: c.grams }];
  });
  return { title: added.title || d.title, items: [...items, ...(added.items ?? [])], unmatched: [...unmatched, ...(added.unmatched ?? [])] };
}

/** What still needs a person before the meal can be saved as it is. */
export type Blocker = 'empty' | 'unmatched' | 'unsure' | 'high';
export function blockerOf(d: PlateDraft, isKid: boolean): Blocker | null {
  if (d.unmatched.length) return 'unmatched';
  if (!d.items.length || d.items.some((i) => !(i.grams > 0))) return 'empty';
  if (d.items.some((i) => i.confidence < LOW_CONFIDENCE)) return 'unsure';
  return exceedsCap(summarize(d.items).high, isKid) ? 'high' : null;
}

/** Throws rather than save a meal that still needs a person. */
export function mealFromDraft(d: PlateDraft, isKid: boolean, at: { now: Date; photoUri?: string; bgBefore: number | null }): Meal {
  if (blockerOf(d, isKid)) throw new Error('the plate still needs checking');
  const s = summarize(d.items);
  return {
    id: newId(), photoUri: at.photoUri, title: d.title.trim() || undefined, eatenAt: at.now.toISOString(), items: d.items, totalCarbs: s.total, carbsLow: s.low, carbsHigh: s.high,
    mealInsulin: null, correctionInsulin: null, dose: null, insulinGivenAt: null, bgBefore: at.bgBefore, bgAfter2h: null, bgAfterAt: null, tags: [], note: '',
  };
}
