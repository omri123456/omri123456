import { authHeader } from '../../cloud/api';
import { loadTzameret } from '../../data/catalog';
import { isHighFat, type CatalogFood } from '../../domain/foodSearch';
import type { MealItem } from '../../domain/types';
import { newId } from '../../domain/id';
import { foodQuestion, type TalkAnswer, type TalkInput } from '../../domain/talk';
import type { RecognizedItem } from '../../domain/recognition';
import { CLAUDE_PAGE, pageSample, recognizeOnPage, talkOnPage } from './claudePage';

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

export const RECOGNIZE_ERROR_HE: Record<string, string> = {
  no_key: 'הזיהוי לא מחובר: חסר מפתח בשרת.',
  bad_key: 'השרת לא הצליח להתחבר לשירות הזיהוי. בודקים את המפתח.',
  busy: 'יותר מדי בקשות כרגע. אפשר לנסות שוב בעוד כמה דקות.',
  offline: 'אין חיבור לשירות הזיהוי.',
  signed_out: 'הזיהוי מהתמונה עובד אחרי שפותחים חשבון.',
  too_large: 'התמונה גדולה מדי.',
  bad_image: 'אי אפשר לקרוא את התמונה הזו.',
  not_allowed: 'הזיהוי צריך אישור להשתמש ב-Claude. טוענים את הדף מחדש ומאשרים.',
  usage_limit: 'נגמרה כרגע מכסת השימוש בחשבון Claude.',
  session: 'צריך להתחבר מחדש ל-Claude.',
};
export const recognizeErrorText = (code: string) => RECOGNIZE_ERROR_HE[code] ?? 'הזיהוי לא הצליח הפעם.';

export async function recognitionAvailable(): Promise<boolean> {
  if (CLAUDE_PAGE) return (await pageSample()) != null;
  try {
    const r = await fetch('/api/health');
    if (!r.headers.get('content-type')?.includes('json')) return false;
    return (await r.json()).recognition === true;
  } catch {
    return false;
  }
}

/** Turns the answer into meal items. Carb values are read from the local database by id, never from the answer. */
export function toRecognized(data: { title?: string; question?: string; items: RecognizedItem[] }, foods: CatalogFood[]): Recognized {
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
      id: newId(), foodId: f.id, nameHe: f.nameHe, seenAs: i.name, carbsPer100g: f.carbsPer100g, grams: i.grams, gramsLow: i.gramsLow, gramsHigh: i.gramsHigh,
      confidence: i.confidence, highFatOrProtein: isHighFat(f), editedByUser: false, source: 'tzameret',
    });
  }
  return { title: data.title ?? '', question: foodQuestion(data.question), items, unmatched };
}

async function post(path: string, body: object, signal?: AbortSignal) {
  const r = await fetch(path, { signal, method: 'POST', headers: { 'content-type': 'application/json', ...(await authHeader()) }, body: JSON.stringify(body) }).catch(() => {
    throw new Error('offline');
  });
  const data = await r.json().catch(() => ({ error: 'failed' }));
  if (!r.ok) throw new Error(data.error ?? 'failed');
  return data;
}

export async function recognizeMeal(image: string, note = '', signal?: AbortSignal): Promise<Recognized> {
  return toRecognized(CLAUDE_PAGE ? await recognizeOnPage(image, note, signal) : await post('/api/recognize', { image, note }, signal), await loadTzameret());
}

export async function talkAboutMeal(input: TalkInput, signal?: AbortSignal): Promise<{ answer: TalkAnswer; foods: Recognized }> {
  const answer: TalkAnswer = CLAUDE_PAGE ? await talkOnPage(input, signal) : await post('/api/talk', input, signal);
  return { answer, foods: toRecognized(answer, await loadTzameret()) };
}
