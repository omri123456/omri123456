import { calculateBolus } from './bolus/bolusCalculator';
import { DOSE_CALCULATION_FOR_ADULTS } from './bolus/featureFlags';
import { LOW_CONFIDENCE } from './carbMath';
import { isLow } from './glucose';
import { icrAt } from './settingsValidation';
import type { Meal, PatientSettings } from './types';

/** A calculation or an approval is only good for this long: glucose and active insulin move on. */
export const DOSE_VALID_MIN = 60;
/** Typed doses above this need a second confirmation when no maximum is set. */
export const CONFIRM_ABOVE_UNITS = 10;
const HARD_MAX_UNITS = 30;

const minutesBetween = (a: string, b: Date) => (b.getTime() - new Date(a).getTime()) / 60000;
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Rounds DOWN to what the pen or pump can deliver. */
export function floorToStep(units: number, step: number): number {
  return round2(Math.floor((units + 1e-9) / step) * step);
}

export function givenUnits(m: Meal): number | null {
  return m.mealInsulin == null && m.correctionInsulin == null ? null : round2((m.mealInsulin ?? 0) + (m.correctionInsulin ?? 0));
}

/** Insulin still active from logged doses, falling linearly to zero over the configured action time. */
export function activeInsulin(meals: Meal[], durationHours: number, now: Date, excludeMealId?: string): number {
  let sum = 0;
  for (const m of meals) {
    const units = givenUnits(m);
    if (m.id === excludeMealId || !units) continue;
    const min = minutesBetween(m.insulinGivenAt ?? m.eatenAt, now);
    if (min < 0) continue;
    sum += units * Math.max(0, 1 - min / (durationHours * 60));
  }
  return round2(sum);
}

export function lastInsulin(meals: Meal[], now: Date, excludeMealId?: string): { units: number; minutesAgo: number } | null {
  let best: { units: number; minutesAgo: number } | null = null;
  for (const m of meals) {
    const units = givenUnits(m);
    if (m.id === excludeMealId || !units) continue;
    const min = Math.round(minutesBetween(m.insulinGivenAt ?? m.eatenAt, now));
    if (min >= 0 && (!best || min < best.minutesAgo)) best = { units, minutesAgo: min };
  }
  return best;
}

export type DoseBlock = 'off' | 'low' | 'bad_bg' | 'need_bg' | 'need_max' | 'review_items' | 'no_carbs' | 'too_old' | 'over_max' | 'bad_settings';

export type DoseCalculation =
  | { status: 'blocked'; reason: DoseBlock }
  | {
      status: 'ok';
      units: number;
      /** Dose at the low and high end of the carb estimate. */
      low: number;
      high: number;
      icr: number;
      carbPart: number;
      correctionPart: number | null;
      /** Units taken off the correction for insulin that is still working. */
      activeInsulin: number | null;
      /** Pump: only the food part, since the app can't see the pump's active insulin and automatic doses. */
      foodOnly: boolean;
    };

export interface DoseContext {
  meal: Meal;
  meals: Meal[];
  settings: PatientSettings;
  /** Glucose now in mg/dL, or null when it wasn't measured. */
  bg: number | null;
  /** The adult confirmed glucose isn't low, when there is no number. */
  confirmedNotLow: boolean;
  now: Date;
}

export function calculateDose({ meal, meals, settings, bg, confirmedNotLow, now }: DoseContext): DoseCalculation {
  const blocked = (reason: DoseBlock): DoseCalculation => ({ status: 'blocked', reason });
  if (!DOSE_CALCULATION_FOR_ADULTS) return blocked('off');
  if (isLow(bg)) return blocked('low');
  if (bg != null && !(bg >= 20 && bg <= 600)) return blocked('bad_bg');
  if (Math.abs(minutesBetween(meal.eatenAt, now)) > DOSE_VALID_MIN) return blocked('too_old');
  if (meal.items.some((i) => i.confidence < LOW_CONFIDENCE)) return blocked('review_items');
  if (!(meal.totalCarbs > 0)) return blocked('no_carbs');
  if (settings.maxDose == null) return blocked('need_max');
  // Someone may approve without seeing the medical settings. Then there is nothing to calculate from.
  if (!settings.icrSchedule.length || !(settings.isf > 0) || !(settings.targetBg > 0)) return blocked('bad_settings');
  if (bg == null && !confirmedNotLow) return blocked('need_bg');

  const pump = settings.deliveryMethod === 'pump';
  const step = settings.doseStep ?? (pump ? 0.1 : 0.5);
  const active = pump ? 0 : activeInsulin(meals, settings.insulinDurationHours, now, meal.id);
  // Active insulin offsets the correction only. It is still covering the food it was given for, so taking it off
  // this meal's food as well would suggest no insulin for a second meal soon after the first.
  const correction = pump || bg == null ? 0 : (bg - settings.targetBg) / settings.isf;
  const iob = Math.min(active, Math.max(0, correction));
  const icr = icrAt(settings.icrSchedule, new Date(meal.eatenAt));
  const at = (carbs: number) =>
    calculateBolus({ carbs, icr, bg: pump ? null : bg, targetBg: settings.targetBg, isf: settings.isf, iob, maxBolus: settings.maxDose! });
  const mid = at(meal.totalCarbs);
  if (mid.status === 'blocked_low_bg') return blocked('low');
  if (mid.status === 'invalid_input') return blocked('bad_settings');
  if (mid.status === 'exceeds_max') return blocked('over_max'); // never show a capped number as if it were the answer
  const edge = (carbs: number) => floorToStep(Math.min(at(carbs).units, settings.maxDose!), step);
  return {
    status: 'ok',
    units: floorToStep(mid.units, step),
    low: edge(meal.carbsLow),
    high: edge(meal.carbsHigh),
    icr,
    carbPart: mid.carbPart,
    correctionPart: pump || bg == null ? null : mid.correctionPart,
    activeInsulin: pump ? null : round2(iob),
    foodOnly: pump,
  };
}

/**
 * waiting: no valid approval yet. approved: an adult set the dose. given: insulin is logged.
 * An approval lapses when the carbs change or after an hour.
 */
export type DoseStatus = 'waiting' | 'approved' | 'given';

export function doseStatus(meal: Meal, now: Date): DoseStatus {
  if (givenUnits(meal) != null) return 'given';
  if (!meal.dose) return 'waiting';
  const age = minutesBetween(meal.dose.approvedAt, now);
  const sameCarbs = Math.abs(meal.dose.carbs - meal.totalCarbs) < 0.05;
  return sameCarbs && age >= -1 && age <= DOSE_VALID_MIN ? 'approved' : 'waiting';
}

/** Checks a dose an adult typed: a number, within the maximum, and deliverable. */
export function checkTypedDose(text: string, settings: PatientSettings): { units: number; needsConfirm: boolean } | { error: string } {
  const t = text.trim().replace(',', '.');
  const n = Number(t);
  if (t === '' || !Number.isFinite(n) || n < 0) return { error: 'מזינים מספר יחידות' };
  const max = settings.maxDose ?? HARD_MAX_UNITS;
  if (n > max) return { error: `מעל המקסימום (${max} יח׳)` };
  const step = settings.doseStep;
  if (step && Math.abs(n / step - Math.round(n / step)) > 1e-6) return { error: `אפשר לתת רק בקפיצות של ${step} יח׳` };
  return { units: n, needsConfirm: n > CONFIRM_ABOVE_UNITS };
}

export function approveDose(meal: Meal, units: number, calculated: number | null, now: Date): Meal {
  return { ...meal, dose: { units, calculated, carbs: meal.totalCarbs, approvedAt: now.toISOString() } };
}

/** Logs the approved dose as given. Does nothing without a valid approval, when glucose is low, or a second time. */
export function markGiven(meal: Meal, now: Date, latestBg: number | null = null): Meal {
  if (doseStatus(meal, now) !== 'approved' || isLow(latestBg ?? meal.bgBefore)) return meal;
  return { ...meal, mealInsulin: meal.dose!.units, insulinGivenAt: now.toISOString() };
}

/** A low someone wrote down stays in charge this long, whatever the sensor says: sensors lag behind. */
const TYPED_LOW_MIN = 15;

/** The glucose to act on for this meal. A fresh low that was typed with the meal beats a higher sensor value. */
export function knownBg(meal: Pick<Meal, 'bgBefore' | 'eatenAt'>, sensor: number | null, now: Date): number | null {
  const age = minutesBetween(meal.eatenAt, now);
  if (isLow(meal.bgBefore) && age <= TYPED_LOW_MIN && !isLow(sensor)) return meal.bgBefore;
  return sensor ?? meal.bgBefore;
}

/** The meal the family is handling now: the latest one from the last three hours without logged insulin. */
export function openMeal(meals: Meal[], now: Date): Meal | null {
  const recent = meals
    .filter((m) => {
      const age = minutesBetween(m.eatenAt, now);
      return age >= -5 && age <= 180 && doseStatus(m, now) !== 'given';
    })
    .sort((a, b) => b.eatenAt.localeCompare(a.eatenAt));
  return recent[0] ?? null;
}
