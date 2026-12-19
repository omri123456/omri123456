import { HIGH_MGDL, LOW_MGDL } from './glucose';
import type { GlucoseReading } from './types';

export const RESPONSE_WINDOW_MIN = 180;

export interface CurvePoint {
  minutes: number; // relative to the reference time
  mgdl: number;
}

/** Readings from `before` minutes before `at` to `after` minutes after it, as relative points, oldest first. */
export function windowAround(readings: GlucoseReading[], at: string, before = 15, after = RESPONSE_WINDOW_MIN): CurvePoint[] {
  const t0 = new Date(at).getTime();
  return readings
    .map((r) => ({ minutes: (new Date(r.at).getTime() - t0) / 60000, mgdl: r.mgdl }))
    .filter((p) => p.minutes >= -before && p.minutes <= after)
    .sort((a, b) => a.minutes - b.minutes);
}

export interface ResponseStats {
  start: number | null; // mg/dL at the meal (closest reading within 15 min before)
  peak: number;
  peakMinutes: number;
  rise: number | null; // peak − start
  /** Minutes after the meal when glucose was back at or below `HIGH_MGDL`, after having been above it. */
  backInRangeMinutes: number | null;
  wentLow: boolean;
  /** The window is cut short (e.g. the meal was less than three hours ago). */
  partial: boolean;
}

/** Describes what glucose did after a meal. Needs at least two points after the meal. */
export function responseStats(points: CurvePoint[]): ResponseStats | null {
  const after = points.filter((p) => p.minutes >= 0);
  if (after.length < 2) return null;
  const pre = points.filter((p) => p.minutes <= 0);
  const start = pre.length ? pre[pre.length - 1].mgdl : after[0].minutes <= 10 ? after[0].mgdl : null;
  let peak = after[0];
  for (const p of after) if (p.mgdl > peak.mgdl) peak = p;
  let backInRangeMinutes: number | null = null;
  if (peak.mgdl > HIGH_MGDL) {
    const back = after.find((p) => p.minutes > peak.minutes && p.mgdl <= HIGH_MGDL);
    backInRangeMinutes = back ? Math.round(back.minutes) : null;
  }
  return {
    start,
    peak: Math.round(peak.mgdl),
    peakMinutes: Math.round(peak.minutes),
    rise: start == null ? null : Math.round(peak.mgdl - start),
    backInRangeMinutes,
    wentLow: after.some((p) => p.mgdl < LOW_MGDL),
    partial: after[after.length - 1].minutes < RESPONSE_WINDOW_MIN - 10,
  };
}

/** Share of readings in 70–180 mg/dL, or null without readings. */
export function timeInRange(readings: Pick<GlucoseReading, 'mgdl'>[]): number | null {
  if (readings.length === 0) return null;
  return readings.filter((r) => r.mgdl >= LOW_MGDL && r.mgdl <= HIGH_MGDL).length / readings.length;
}

/** Reading closest to a time, within `toleranceMin`. */
export function readingNear(readings: GlucoseReading[], at: Date, toleranceMin = 10): GlucoseReading | null {
  let best: GlucoseReading | null = null;
  let bestD = Infinity;
  for (const r of readings) {
    const d = Math.abs(new Date(r.at).getTime() - at.getTime());
    if (d < bestD) {
      best = r;
      bestD = d;
    }
  }
  return best && bestD <= toleranceMin * 60000 ? best : null;
}

export function formatDuration(min: number): string {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  if (h === 0) return `${m} דק׳`;
  return m === 0 ? `${h} ש׳` : `${h}:${String(m).padStart(2, '0')} ש׳`;
}
