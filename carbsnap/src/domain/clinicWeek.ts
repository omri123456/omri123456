import type { Meal } from './types';

export const CLINIC_LOG_DAYS = 7;
export const POST_MEAL_HOURS = 2;

/** Local calendar date for a YYYY-MM-DD string (midnight local time). */
export function parseLocalDate(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function toYmd(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function addDays(d: Date, days: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + days);
  return r;
}

export interface ClinicWindow {
  start: Date; // first logging day, 00:00
  end: Date; // visit day, 00:00 (exclusive)
}

export function clinicWindow(visitDate: string): ClinicWindow {
  const end = parseLocalDate(visitDate);
  return { start: addDays(end, -CLINIC_LOG_DAYS), end };
}

export type ClinicPhase = 'before' | 'active' | 'after';

export function clinicPhase(visitDate: string, now: Date): ClinicPhase {
  const { start, end } = clinicWindow(visitDate);
  if (now < start) return 'before';
  if (now < end) return 'active';
  return 'after';
}

/** 1-based day of the clinic week, or null outside it. */
export function clinicDay(visitDate: string, now: Date): number | null {
  if (clinicPhase(visitDate, now) !== 'active') return null;
  const { start } = clinicWindow(visitDate);
  const today = parseLocalDate(toYmd(now));
  return Math.round((today.getTime() - start.getTime()) / 86_400_000) + 1;
}

export function mealsInWindow(meals: Meal[], visitDate: string): Meal[] {
  const { start, end } = clinicWindow(visitDate);
  return meals
    .filter((m) => {
      const t = new Date(m.eatenAt);
      return t >= start && t < end;
    })
    .sort((a, b) => a.eatenAt.localeCompare(b.eatenAt));
}

export type MissingField = 'bgBefore' | 'bgAfter2h' | 'mealInsulin';

/**
 * What a meal still lacks for the clinic diary. The post-meal glucose only counts as missing
 * once two hours have passed. Correction insulin is optional (often there is none).
 */
export function missingFields(meal: Meal, now: Date): MissingField[] {
  const missing: MissingField[] = [];
  if (meal.bgBefore == null) missing.push('bgBefore');
  if (meal.mealInsulin == null) missing.push('mealInsulin');
  const due = new Date(meal.eatenAt).getTime() + POST_MEAL_HOURS * 3_600_000;
  if (meal.bgAfter2h == null && now.getTime() >= due) missing.push('bgAfter2h');
  return missing;
}

export interface Completeness {
  meals: number;
  complete: number;
  incomplete: { meal: Meal; missing: MissingField[] }[];
  /** 0..1; 1 when there are no meals yet (nothing is missing). */
  ratio: number;
}

export function completeness(meals: Meal[], now: Date): Completeness {
  const incomplete = meals
    .map((meal) => ({ meal, missing: missingFields(meal, now) }))
    .filter((x) => x.missing.length > 0);
  const complete = meals.length - incomplete.length;
  return { meals: meals.length, complete, incomplete, ratio: meals.length === 0 ? 1 : complete / meals.length };
}

export function postMealReminderTime(eatenAt: string): Date {
  return new Date(new Date(eatenAt).getTime() + POST_MEAL_HOURS * 3_600_000);
}

export interface DiaryDay {
  ymd: string;
  date: Date;
  meals: Meal[];
  carbs: number;
  low: number;
  high: number;
}

/** The Sunday-to-Saturday week around a date, with what was logged each day, meals newest first. */
export function diaryWeek(meals: Meal[], around: Date): DiaryDay[] {
  const sunday = addDays(new Date(around.getFullYear(), around.getMonth(), around.getDate()), -around.getDay());
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(sunday, i);
    const ymd = toYmd(date);
    const own = meals.filter((m) => toYmd(new Date(m.eatenAt)) === ymd).sort((a, b) => b.eatenAt.localeCompare(a.eatenAt));
    const sum = (k: 'totalCarbs' | 'carbsLow' | 'carbsHigh') => own.reduce((s, m) => s + m[k], 0);
    return { ymd, date, meals: own, carbs: sum('totalCarbs'), low: sum('carbsLow'), high: sum('carbsHigh') };
  });
}
