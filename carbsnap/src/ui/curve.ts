import { glucoseBand, type GlucoseBand } from '../domain/glucose';

export interface XY {
  x: number;
  y: number;
  v: number; // mg/dL
}

/** Smooth path through points (Catmull-Rom converted to cubic Bézier). */
export function smoothPath(pts: XY[]): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M${pts[0].x},${pts[0].y}`;
  let d = `M${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
  }
  return d;
}

type Band = 'low' | 'in_range' | 'high';
const simple = (b: GlucoseBand): Band => (b === 'very_low' ? 'low' : b);

/** Splits a series into runs of the same band (sharing the boundary point) so each run gets its own color. */
export function bandRuns(pts: XY[]): { band: Band; pts: XY[] }[] {
  const runs: { band: Band; pts: XY[] }[] = [];
  for (const p of pts) {
    const b = simple(glucoseBand(p.v));
    const last = runs[runs.length - 1];
    if (last && last.band === b) last.pts.push(p);
    else {
      const prev = last?.pts[last.pts.length - 1];
      runs.push({ band: b, pts: prev ? [prev, p] : [p] });
    }
  }
  return runs;
}
