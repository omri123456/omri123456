import { responseStats, windowAround, type CurvePoint, type ResponseStats } from '../../domain/glucoseCurve';
import { mealSlot, SLOT_LABELS_HE } from '../../domain/patterns';
import type { GlucoseReading, Meal } from '../../domain/types';

const DANGLING = new Set(['עם', 'בלי', 'ללא', 'של', 'או', 'ברוטב', 'בשמן', 'לא']);

/** The part before the first comma, at most 4 words, without a connecting word left at the end. */
export function shortName(name: string): string {
  const words = name.split(',')[0].split(' ').slice(0, 4);
  while (words.length > 1 && DANGLING.has(words[words.length - 1])) words.pop();
  return words.join(' ');
}

export function mealTitle(meal: Meal): string {
  if (meal.title?.trim()) return meal.title.trim();
  const names = meal.items.map((i) => shortName(i.nameHe));
  if (names.length === 0) return 'ארוחה';
  return names.length <= 2 ? names.join(' ו') : `${names.slice(0, 2).join(', ')} ועוד ${names.length - 2}`;
}

export function timeLabel(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

const SLOT_SINGULAR: Record<string, string> = { breakfast: 'ארוחת בוקר', lunch: 'ארוחת צהריים', dinner: 'ארוחת ערב', other: 'ביניים' };
export function slotLabel(iso: string): string {
  return SLOT_SINGULAR[mealSlot(iso)] ?? SLOT_LABELS_HE.other;
}

/** CGM curve around the meal when there are readings, otherwise the manual before/after values. */
export function mealCurve(meal: Meal, readings: GlucoseReading[]): CurvePoint[] {
  const cgm = windowAround(readings, meal.eatenAt);
  if (cgm.filter((p) => p.minutes >= 0).length >= 3) return cgm;
  const pts: CurvePoint[] = [];
  if (meal.bgBefore != null) pts.push({ minutes: 0, mgdl: meal.bgBefore });
  if (meal.bgAfter2h != null) {
    const mins = meal.bgAfterAt ? Math.round((new Date(meal.bgAfterAt).getTime() - new Date(meal.eatenAt).getTime()) / 60000) : 120;
    pts.push({ minutes: Math.min(180, Math.max(1, mins)), mgdl: meal.bgAfter2h });
  }
  return pts;
}

export function mealStats(meal: Meal, readings: GlucoseReading[]): ResponseStats | null {
  return responseStats(mealCurve(meal, readings));
}
