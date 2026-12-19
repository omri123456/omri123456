/**
 * Glucose bands (mg/dL). Standard consensus thresholds (International Consensus on Time in Range):
 * below 70 is low, below 54 very low, above 180 high. Confirm individual targets with the care team.
 */
export const LOW_MGDL = 70;
export const VERY_LOW_MGDL = 54;
export const HIGH_MGDL = 180;

export type GlucoseBand = 'very_low' | 'low' | 'in_range' | 'high';

export function glucoseBand(mgdl: number): GlucoseBand {
  if (mgdl < VERY_LOW_MGDL) return 'very_low';
  if (mgdl < LOW_MGDL) return 'low';
  if (mgdl > HIGH_MGDL) return 'high';
  return 'in_range';
}

export function isLow(mgdl: number | null): boolean {
  return mgdl != null && mgdl < LOW_MGDL;
}
