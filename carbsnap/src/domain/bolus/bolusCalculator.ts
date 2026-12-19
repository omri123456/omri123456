import { LOW_MGDL } from '../glucose';

/**
 * Bolus = carbs / ICR + (BG − target) / ISF − IOB.
 * Pure and unit-tested; NOT wired to any screen (see featureFlags.ts).
 */
export interface BolusInput {
  carbs: number; // g
  icr: number; // g/U
  bg: number | null; // mg/dL
  targetBg: number; // mg/dL
  isf: number; // mg/dL per U
  iob: number; // U
  maxBolus: number; // U, hard ceiling
}

export type BolusResult =
  | { status: 'blocked_low_bg'; units: 0 }
  | { status: 'invalid_input'; units: 0; reason: string }
  | { status: 'exceeds_max'; units: number; uncapped: number }
  | { status: 'ok'; units: number; carbPart: number; correctionPart: number };

const round2 = (n: number) => Math.round(n * 100) / 100;

export function calculateBolus(i: BolusInput): BolusResult {
  const positive = (n: number) => Number.isFinite(n) && n > 0;
  if (!positive(i.icr) || !positive(i.isf) || !positive(i.maxBolus) || !positive(i.targetBg))
    return { status: 'invalid_input', units: 0, reason: 'settings' };
  if (!(i.carbs >= 0) || !(i.iob >= 0)) return { status: 'invalid_input', units: 0, reason: 'carbs_or_iob' };
  if (i.bg != null && !(i.bg > 0)) return { status: 'invalid_input', units: 0, reason: 'bg' };
  // Never suggest insulin when glucose is low.
  if (i.bg != null && i.bg < LOW_MGDL) return { status: 'blocked_low_bg', units: 0 };

  const carbPart = i.carbs / i.icr;
  const correctionPart = i.bg == null ? 0 : (i.bg - i.targetBg) / i.isf;
  const raw = Math.max(0, carbPart + correctionPart - i.iob);
  if (raw > i.maxBolus) return { status: 'exceeds_max', units: round2(i.maxBolus), uncapped: round2(raw) };
  return { status: 'ok', units: round2(raw), carbPart: round2(carbPart), correctionPart: round2(correctionPart) };
}
