import { authHeader } from '../../cloud/api';
import { loadTzameret } from '../../data/catalog';
import { isHighFat, type CatalogFood } from '../../domain/foodSearch';
import type { MealItem } from '../../domain/types';
import { newId } from '../../domain/id';

export interface Unmatched {
  id: string;
  name: string;
  grams: number;
}
export interface Recognized {
  title: string;
  question: string;
  items: MealItem[];
  /** Seen in the photo but not found in the database: the user must resolve these. */
  unmatched: Unmatched[];
}
interface ServerItem {
  name: string;
  grams: number;
  gramsLow: number;
  gramsHigh: number;
  confidence: number;
  foodId: string | null;
}

export const RECOGNIZE_ERROR_HE: Record<string, string> = {
  no_key: 'הזיהוי לא מחובר: חסר מפתח בשרת.',
  bad_key: 'השרת לא הצליח להתחבר לשירות הזיהוי. בודקים את המפתח.',
  busy: 'יותר מדי בקשות כרגע. אפשר לנסות שוב בעוד כמה דקות.',
  offline: 'אין חיבור לשירות הזיהוי.',
  signed_out: 'הזיהוי מהתמונה עובד אחרי שפותחים חשבון.',
  too_large: 'התמונה גדולה מדי.',
};
export const recognizeErrorText = (code: string) => RECOGNIZE_ERROR_HE[code] ?? 'הזיהוי לא הצליח הפעם.';

export async function recognitionAvailable(): Promise<boolean> {
  try {
    const r = await fetch('/api/health');
    if (!r.headers.get('content-type')?.includes('json')) return false;
    return (await r.json()).recognition === true;
  } catch {
    return false;
  }
}

/** Turns the server's answer into meal items. Carb values are read from the local database by id, never from the answer. */
export function toRecognized(data: { title?: string; question?: string; items: ServerItem[] }, foods: CatalogFood[]): Recognized {
  const byId = new Map(foods.map((f) => [f.id, f]));
  const items: MealItem[] = [];
  const unmatched: Unmatched[] = [];
  for (const i of data.items) {
    const f = i.foodId ? byId.get(i.foodId) : undefined;
    if (!f) {
      unmatched.push({ id: newId(), name: i.name, grams: i.grams });
      continue;
    }
    items.push({
      id: newId(), foodId: f.id, nameHe: f.nameHe, carbsPer100g: f.carbsPer100g, grams: i.grams, gramsLow: i.gramsLow, gramsHigh: i.gramsHigh,
      confidence: i.confidence, highFatOrProtein: isHighFat(f), editedByUser: false, source: 'tzameret',
    });
  }
  return { title: data.title ?? '', question: data.question ?? '', items, unmatched };
}

export async function recognizeMeal(image: string): Promise<Recognized> {
  const r = await fetch('/api/recognize', { method: 'POST', headers: { 'content-type': 'application/json', ...(await authHeader()) }, body: JSON.stringify({ image }) }).catch(() => {
    throw new Error('offline');
  });
  const data = await r.json().catch(() => ({ error: 'failed' }));
  if (!r.ok) throw new Error(data.error ?? 'failed');
  return toRecognized(data, await loadTzameret());
}
