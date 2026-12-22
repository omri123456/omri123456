import type { IcrScheduleEntry, PatientSettings } from './types';

/**
 * Plausibility ranges, not recommendations. They catch typos (e.g. ISF 5 instead of 50).
 * The real values always come from the care team. ISF and target are in mg/dL.
 */
export const RANGES = {
  icr: { min: 2, max: 50 },
  isf: { min: 10, max: 200 },
  targetBg: { min: 80, max: 180 },
  insulinDurationHours: { min: 2, max: 8 },
  maxDose: { min: 0.5, max: 30 },
} as const;

export type SettingsErrors = Partial<Record<'icrSchedule' | 'isf' | 'targetBg' | 'insulinDurationHours' | 'maxDose', string>>;

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function minutesOf(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function inRange(v: number, r: { min: number; max: number }) {
  return Number.isFinite(v) && v >= r.min && v <= r.max;
}

export function validateIcrSchedule(schedule: IcrScheduleEntry[]): string | null {
  if (schedule.length === 0) return 'יש להזין לפחות יחס פחמימה אחד';
  const seen = new Set<string>();
  for (const e of schedule) {
    if (!TIME_RE.test(e.start)) return `שעה לא תקינה: ${e.start}`;
    if (seen.has(e.start)) return `השעה ${e.start} מופיעה פעמיים`;
    seen.add(e.start);
    if (!inRange(e.icr, RANGES.icr)) return `יחס פחמימה צריך להיות בין ${RANGES.icr.min} ל-${RANGES.icr.max} גרם ליחידה`;
  }
  return null;
}

/** Ratios are needed only when the app calculates. Otherwise the person's own pump or plan holds them. */
export function validateSettings(s: PatientSettings, needRatios = true): SettingsErrors {
  const errors: SettingsErrors = {};
  if (s.maxDose != null && !inRange(s.maxDose, RANGES.maxDose)) errors.maxDose = `מינון מרבי צריך להיות בין ${RANGES.maxDose.min} ל-${RANGES.maxDose.max} יחידות`;
  if (!needRatios) return errors;
  const icr = validateIcrSchedule(s.icrSchedule);
  if (icr) errors.icrSchedule = icr;
  if (!inRange(s.isf, RANGES.isf)) errors.isf = `פקטור רגישות צריך להיות בין ${RANGES.isf.min} ל-${RANGES.isf.max} mg/dL ליחידה`;
  if (!inRange(s.targetBg, RANGES.targetBg)) errors.targetBg = `ערך יעד צריך להיות בין ${RANGES.targetBg.min} ל-${RANGES.targetBg.max} mg/dL`;
  if (!inRange(s.insulinDurationHours, RANGES.insulinDurationHours))
    errors.insulinDurationHours = `משך פעולה צריך להיות בין ${RANGES.insulinDurationHours.min} ל-${RANGES.insulinDurationHours.max} שעות`;
  return errors;
}

/** ICR in effect at a given local time: the last entry whose start is at or before it, wrapping past midnight. */
export function icrAt(schedule: IcrScheduleEntry[], date: Date): number {
  if (schedule.length === 0) throw new Error('empty ICR schedule');
  const sorted = [...schedule].sort((a, b) => minutesOf(a.start) - minutesOf(b.start));
  const now = date.getHours() * 60 + date.getMinutes();
  let current = sorted[sorted.length - 1];
  for (const e of sorted) if (minutesOf(e.start) <= now) current = e;
  return current.icr;
}
