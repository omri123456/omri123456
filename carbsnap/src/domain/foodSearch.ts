/**
 * Search over the food catalogue (Tzameret + the user's own foods). Hebrew-aware:
 * ignores geresh/quotes and punctuation, matches every query word as a prefix of some word in the name,
 * and ranks plain generic entries ("אורז לבן, מבושל") above branded or composite ones.
 */
export interface Portion {
  label: string;
  grams: number;
}

export interface CatalogFood {
  id: string;
  nameHe: string;
  nameEn: string;
  carbsPer100g: number;
  fiber: number | null;
  fat: number | null;
  protein: number | null;
  portions: Portion[];
  source: 'tzameret' | 'label' | 'user';
}

/** Raw row from src/data/tzameret.json. */
export type TzameretRow = [string, string, string, number, number | null, number | null, number | null, [string, number][]];

export function fromTzameret(r: TzameretRow): CatalogFood {
  return {
    id: `tz:${r[0]}`,
    nameHe: r[1],
    nameEn: r[2],
    carbsPer100g: r[3],
    fiber: r[4],
    fat: r[5],
    protein: r[6],
    portions: r[7].map(([label, grams]) => ({ label, grams })),
    source: 'tzameret',
  };
}

/** Fat at or above this (g per 100 g) marks a food as high-fat by default: it delays and raises the glucose peak. */
export const HIGH_FAT_PER_100G = 10;

export function isHighFat(f: Pick<CatalogFood, 'fat'>): boolean {
  return f.fat != null && f.fat >= HIGH_FAT_PER_100G;
}

export function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\u0591-\u05C7]/g, '') // niqqud
    .replace(/["'׳״`’]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function words(s: string): string[] {
  return normalize(s).split(' ').filter(Boolean);
}

export function scoreFood(name: string, nameEn: string, query: string): number | null {
  const q = words(query);
  if (q.length === 0) return null;
  const he = words(name);
  const en = words(nameEn);
  let score = 0;
  for (const [i, t] of q.entries()) {
    const hi = he.findIndex((w) => w.startsWith(t) || (t.length > 1 && w.startsWith('ה' + t)));
    const ei = en.findIndex((w) => w.startsWith(t));
    if (hi < 0 && ei < 0) return null;
    if (hi === 0 && i === 0) score += 50; // name starts with the first query word
    if (hi >= 0 && he[hi] === t) score += 10; // whole word
    score += hi >= 0 ? 5 - Math.min(hi, 5) : 0;
  }
  // Shorter names are usually the generic item; commas mark descriptions and brands.
  score -= Math.min(name.length, 80) / 4;
  score -= (name.match(/,/g)?.length ?? 0) * 2;
  return score;
}

export function searchFoods<T extends Pick<CatalogFood, 'nameHe' | 'nameEn'>>(foods: T[], query: string, limit = 12): T[] {
  const scored: { f: T; s: number }[] = [];
  for (const f of foods) {
    const s = scoreFood(f.nameHe, f.nameEn, query);
    if (s != null) scored.push({ f, s });
  }
  return scored.sort((a, b) => b.s - a.s).slice(0, limit).map((x) => x.f);
}
