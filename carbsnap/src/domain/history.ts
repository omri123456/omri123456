import { givenUnits } from './dose';
import type { Meal, MealChange } from './types';

const AFTER_MIN = 120;

/** An adult saw the low and measured again: replaced lows no longer stand. */
export const settle = (meals: Meal[]): Meal[] => meals.map((m) => (m.changes ? { ...m, changes: m.changes.map((x) => ({ ...x, settled: true })) } : m));

/**
 * Keeps what a new version of a meal replaces or erases: insulin that was logged and glucose that was written down.
 * In a shared diary the server keeps its own record of the same thing (supabase/migrations/0002_history.sql).
 */
export function withChanges(prev: Meal | undefined, next: Meal, byAdult: boolean, now: Date): Meal {
  if (!prev) return next;
  const kept: MealChange[] = [];
  const keep = (what: MealChange['what'], value: number, at: string) => kept.push({ what, value, at, changedAt: now.toISOString(), byAdult });
  const units = givenUnits(prev);
  if (units != null && (givenUnits(next) !== units || (next.insulinGivenAt ?? null) !== (prev.insulinGivenAt ?? null))) keep('insulin', units, prev.insulinGivenAt ?? prev.eatenAt);
  if (prev.bgBefore != null && next.bgBefore !== prev.bgBefore) keep('before', prev.bgBefore, prev.eatenAt);
  if (prev.bgAfter2h != null && next.bgAfter2h !== prev.bgAfter2h) keep('after', prev.bgAfter2h, prev.bgAfterAt ?? new Date(new Date(prev.eatenAt).getTime() + AFTER_MIN * 60000).toISOString());
  const all = [...(prev.changes ?? []), ...kept];
  return all.length ? { ...next, changes: all } : next;
}
