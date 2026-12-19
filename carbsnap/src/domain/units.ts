import type { GlucoseUnit } from './types';

/** mg/dL per mmol/L for glucose (molar mass 180.16 g/mol). */
export const MGDL_PER_MMOL = 18.016;

export function toMgdl(value: number, unit: GlucoseUnit): number {
  return unit === 'mg/dL' ? value : value * MGDL_PER_MMOL;
}

export function fromMgdl(mgdl: number, unit: GlucoseUnit): number {
  return unit === 'mg/dL' ? mgdl : mgdl / MGDL_PER_MMOL;
}

/** Display string: whole numbers for mg/dL, one decimal for mmol/L. */
export function formatGlucose(mgdl: number, unit: GlucoseUnit): string {
  const v = fromMgdl(mgdl, unit);
  return unit === 'mg/dL' ? String(Math.round(v)) : v.toFixed(1);
}

/** Parses user input in the given unit; returns mg/dL, or null when empty or not a number. */
export function parseGlucose(input: string, unit: GlucoseUnit): number | null {
  const t = input.trim().replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  if (!Number.isFinite(n) || n <= 0) return null;
  return toMgdl(n, unit);
}
