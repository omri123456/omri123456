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

const FINALS: Record<string, string> = { ך: 'כ', ם: 'מ', ן: 'נ', ף: 'פ', ץ: 'צ' };
/** Final letters become regular ones, so that מטוגן opens מטוגנים and לבן opens לבנה. */
function words(s: string): string[] {
  return normalize(s).replace(/[ךםןףץ]/g, (l) => FINALS[l]).split(' ').filter(Boolean);
}

/** Takes a word from words(). The part of a Hebrew word that stays when gender or number changes: מבושלת, מבושלות and מבושל meet at מבושל. */
export function stem(w: string): string {
  const x = w.replace(/יי/g, 'י').replace(/וו/g, 'ו');
  const m = /^(.{3,}?)(?:יות|ות|ימ|יה|ת|ה|י)$/.exec(x);
  return m ? m[1] : x;
}

/** What people say, and how the database puts it. Applied when a search opens with these words. */
const SAID: [string, string][] = [
  ["צ'יפס", "תפוחי אדמה מטוגנים צ'יפס"],
  ['באגט', 'לחם בגט'],
  ['פסטה', 'אטריות פסטה'],
  ['ספגטי', 'אטריות פסטה חיטה'],
  ['פנה', 'אטריות פסטה חיטה'],
  ['פוזילי', 'אטריות פסטה חיטה'],
  ['מקרוני', 'אטריות פסטה חיטה'],
  ['קולה זירו', 'משקה קל קולה דיאט'],
  ['קולה דיאט', 'משקה קל קולה דיאט'],
  ['דיאט קולה', 'משקה קל קולה דיאט'],
  ['קוקה קולה זירו', 'משקה קל קולה דיאט'],
  ['קולה', 'משקה קל קולה'],
  ['קוקה קולה', 'משקה קל קולה'],
  ['חומוס ממרח', 'סלט חומוס'],
  ['ממרח חומוס', 'סלט חומוס'],
  ['פיצה מרגריטה', 'פיצה גבינה'],
  ['שניצל עוף', 'שניצל חזה עוף מטוגן'],
  ['מילקי', 'מעדן חלב מילקי'],
];
/** What a single word means at the table. Only when it is all that was asked: שניצל תירס and טחינה גולמית are other foods. */
const ALONE: Record<string, string> = { חומוס: 'סלט חומוס', שניצל: 'שניצל חזה עוף מטוגן', פלאפל: 'כדורי פלאפל מטוגנים', טחינה: 'סלט טחינה' };

/** The query itself, and the same query in the database's words when there is one. */
export function phrasings(query: string): string[] {
  const q = normalize(query);
  if (Object.hasOwn(ALONE, q)) return [q, ALONE[q]];
  const hit = SAID.map(([say, db]) => [normalize(say), normalize(db)]).filter(([say]) => q === say || q.startsWith(`${say} `)).sort((a, b) => b[0].length - a[0].length)[0];
  return hit ? [q, hit[1] + q.slice(hit[0].length)] : [q];
}

/** Foods as they are sold before cooking. Nobody's plate holds them, so they come last unless that is what was asked for. */
const NOT_ON_A_PLATE = ['יבש', 'קמח', 'אבקה', 'להכנת', 'גולמי', 'מיובש'].map((w) => words(w)[0]);
function uncooked(name: string, query: string): boolean {
  const has = (s: string) => /לא מבושל/.test(normalize(s)) || words(s).some((w) => NOT_ON_A_PLATE.includes(stem(w)));
  return has(name) && !has(query);
}

export function scoreFood(name: string, nameEn: string, query: string): number | null {
  const q = words(query);
  if (q.length === 0) return null;
  const he = words(name);
  const en = words(nameEn);
  let score = 0;
  for (const [i, t] of q.entries()) {
    const exact = he.findIndex((w) => w.startsWith(t) || (t.length > 1 && w.startsWith('ה' + t)));
    const root = stem(t);
    const hi = exact >= 0 ? exact : he.findIndex((w) => stem(w) === root || (root !== t && w.startsWith(root)));
    const ei = en.findIndex((w) => w.startsWith(t));
    if (hi < 0 && ei < 0) return null;
    if (hi === 0 && i === 0) score += 50; // name starts with the first query word
    if (hi >= 0 && he[hi] === t) score += 10; // whole word
    else if (exact < 0 && hi >= 0 && stem(he[hi]) === root) score += 6; // same word, other gender or number
    score += hi >= 0 ? 5 - Math.min(hi, 5) : 0;
  }
  // Shorter names are usually the generic item; commas mark descriptions and brands.
  score -= Math.min(name.length, 80) / 4;
  score -= (name.match(/,/g)?.length ?? 0) * 2;
  if (uncooked(name, query)) score -= 40;
  return score;
}

export function searchFoods<T extends Pick<CatalogFood, 'nameHe' | 'nameEn'>>(foods: T[], query: string, limit = 12): T[] {
  const ways = phrasings(query);
  const scored: { f: T; s: number }[] = [];
  for (const f of foods) {
    const s = Math.max(...ways.map((w) => scoreFood(f.nameHe, f.nameEn, w) ?? -Infinity));
    if (s > -Infinity) scored.push({ f, s });
  }
  return scored.sort((a, b) => b.s - a.s).slice(0, limit).map((x) => x.f);
}
