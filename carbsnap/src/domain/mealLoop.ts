import { DOSE_VALID_MIN, doseStatus, givenUnits } from './dose';
import { isLow } from './glucose';
import { readingNear } from './glucoseCurve';
import type { GlucoseReading, Meal } from './types';

/**
 * A meal is a loop: eaten, insulin logged, glucose looked at afterwards. This file only says which of the three is
 * still open. It never says how much to inject, or that anything should be injected: a missing entry can also mean
 * that someone injected and forgot to write it down.
 */

/** An approved amount nobody marked as given for this long turns into a question. */
export const ASK_AFTER_MIN = 15;
/** After this the question is too old to answer well; the meal just shows as unlogged. */
export const ASK_UNTIL_MIN = 12 * 60;
export const AFTER_FROM_MIN = 120;
export const AFTER_UNTIL_MIN = 240;
/** Fat and protein keep raising glucose three to five hours after the meal (Smart et al., Diabetes Care 2013). */
export const LATE_FROM_MIN = 180;
export const LATE_UNTIL_MIN = 300;
/** After this long it is time to measure again. */
const LOW_STANDS_MIN = 15;
/** A replaced low that was measured longer ago than this is history. */
const REPLACED_LOW_MIN = 60;

export type InsulinStep =
  | { state: 'given'; units: number; at: string }
  /** Waiting for an adult, or approved a moment ago. */
  | { state: 'waiting' | 'approved' }
  /** Time passed and nothing is written down: was it given? */
  | { state: 'ask' }
  | { state: 'unlogged' }
  /** No carbs, or a low is being treated: nothing is expected. */
  | { state: 'none' };

export type AfterStep =
  | { state: 'known'; mgdl: number; at: string }
  | { state: 'early' | 'due'; from: Date }
  | { state: 'missed' }
  /** The family does not follow glucose in the app. */
  | { state: 'off' };

export interface MealLoop {
  insulin: InsulinStep;
  after: AfterStep;
  closed: boolean;
  /** For a meal high in fat or protein: when another look at glucose is worthwhile. Null once that time has passed. */
  late: { from: Date; until: Date } | null;
}

export interface LoopContext {
  now: Date;
  readings: GlucoseReading[];
  followGlucose: boolean;
}

const minutesSince = (iso: string, now: Date) => (now.getTime() - new Date(iso).getTime()) / 60000;
const plus = (iso: string, min: number) => new Date(new Date(iso).getTime() + min * 60000);

function insulinStep(meal: Meal, now: Date): InsulinStep {
  const units = givenUnits(meal);
  if (units != null) return { state: 'given', units, at: meal.insulinGivenAt ?? meal.eatenAt };
  if (meal.totalCarbs < 1) return { state: 'none' };
  const age = minutesSince(meal.eatenAt, now);
  if (isLow(meal.bgBefore) && age < DOSE_VALID_MIN) return { state: 'none' };
  if (age > ASK_UNTIL_MIN) return { state: 'unlogged' };
  if (doseStatus(meal, now) === 'approved') return { state: minutesSince(meal.dose!.approvedAt, now) >= ASK_AFTER_MIN ? 'ask' : 'approved' };
  return { state: age >= DOSE_VALID_MIN ? 'ask' : 'waiting' };
}

function afterStep(meal: Meal, { now, readings, followGlucose }: LoopContext): AfterStep {
  const from = plus(meal.eatenAt, AFTER_FROM_MIN);
  if (meal.bgAfter2h != null) return { state: 'known', mgdl: meal.bgAfter2h, at: meal.bgAfterAt ?? from.toISOString() };
  const sensor = now >= from ? readingNear(readings, from, 10) : null;
  if (sensor) return { state: 'known', mgdl: sensor.mgdl, at: sensor.at };
  if (!followGlucose) return { state: 'off' };
  if (now < from) return { state: 'early', from };
  return now <= plus(meal.eatenAt, AFTER_UNTIL_MIN) ? { state: 'due', from } : { state: 'missed' };
}

/** A sprinkle of cheese does not make a meal heavy; a portion of it does. */
const HEAVY_FROM_G = 40;
export const isHeavy = (meal: Meal) => meal.tags.includes('high_fat') || meal.items.some((i) => i.highFatOrProtein && i.grams >= HEAVY_FROM_G);

export function mealLoop(meal: Meal, ctx: LoopContext): MealLoop {
  const insulin = insulinStep(meal, ctx.now);
  const after = afterStep(meal, ctx);
  const until = plus(meal.eatenAt, LATE_UNTIL_MIN);
  return {
    insulin,
    after,
    closed: (insulin.state === 'given' || insulin.state === 'none') && after.state !== 'early' && after.state !== 'due',
    late: ctx.followGlucose && isHeavy(meal) && ctx.now < until ? { from: plus(meal.eatenAt, LATE_FROM_MIN), until } : null,
  };
}

/**
 * The one meal the home screen is about: first one where insulin is waiting or unanswered, then one whose glucose
 * can be checked now, then simply the latest. Newest first within each.
 */
export function mealInFocus(meals: Meal[], ctx: LoopContext): { meal: Meal; loop: MealLoop } | null {
  const recent = meals
    .filter((m) => minutesSince(m.eatenAt, ctx.now) >= -5 && minutesSince(m.eatenAt, ctx.now) <= ASK_UNTIL_MIN)
    .sort((a, b) => b.eatenAt.localeCompare(a.eatenAt))
    .map((meal) => ({ meal, loop: mealLoop(meal, ctx) }));
  const has = (...s: InsulinStep['state'][]) => recent.find((x) => s.includes(x.loop.insulin.state));
  return has('waiting', 'approved') ?? has('ask') ?? recent.find((x) => x.loop.after.state === 'due') ?? recent[0] ?? null;
}

/** Writes down insulin that was already given. A record of the past, so it is kept even when glucose is low now. */
export function logPast(meal: Meal, units: number, at: Date): Meal {
  if (givenUnits(meal) != null || !(units >= 0)) return meal;
  return { ...meal, mealInsulin: units, insulinGivenAt: at.toISOString() };
}

export function logAfter(meal: Meal, mgdl: number, at: Date): Meal {
  return { ...meal, bgAfter2h: mgdl, bgAfterAt: at.toISOString() };
}

/**
 * A low that needs attention now, whichever meal it was written with: nothing may be approved while it stands. The
 * sensor and typed values are looked at apart, because sensors lag: a higher sensor value does not cancel a typed low,
 * only a newer typed value or fifteen minutes do. A low that was replaced or erased on the child's side stands as
 * well, until an adult measures again and writes the new value. The server checks the same (standing_low in 0002_history.sql).
 */
export function currentLow(meals: Meal[], readings: GlucoseReading[], now: Date): number | null {
  const newest = (xs: { at: string; mgdl: number }[]) => xs
    .filter((r) => { const min = minutesSince(r.at, now); return min >= -1 && min <= LOW_STANDS_MIN; })
    .sort((a, b) => b.at.localeCompare(a.at))[0];
  const typed = newest(meals.flatMap((m) => [
    // Approving stores the glucose that was checked then, so that is when it was measured.
    ...(m.bgBefore != null ? [{ at: m.dose?.approvedAt ?? m.eatenAt, mgdl: m.bgBefore }] : []),
    ...(m.bgAfter2h != null && m.bgAfterAt ? [{ at: m.bgAfterAt, mgdl: m.bgAfter2h }] : []),
  ]));
  const replaced = newest(meals.flatMap((m) => m.changes ?? [])
    .filter((x) => x.what !== 'insulin' && isLow(x.value) && !x.byAdult && minutesSince(x.at, now) <= REPLACED_LOW_MIN && !x.settled)
    .map((x) => ({ at: x.changedAt, mgdl: x.value })));
  return newest([typed, newest(readings), replaced].filter((r) => r != null && isLow(r.mgdl)))?.mgdl ?? null;
}
