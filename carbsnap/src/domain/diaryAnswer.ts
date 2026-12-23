import type { DiarySpan } from './talk';
import type { Meal } from './types';
import { ltr } from '../ui/bidi';

const dayOf = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const clock = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const count = (n: number) => (n === 1 ? 'ארוחה אחת' : `${n} ארוחות`);
const range = (ms: Meal[]) => {
  const low = Math.round(ms.reduce((s, m) => s + m.carbsLow, 0));
  const high = Math.round(ms.reduce((s, m) => s + m.carbsHigh, 0));
  return low === high ? '' : ` (${ltr(`${low}–${high}`)})`;
};

/** Answers a question about the diary from the diary itself. */
export function diaryAnswer(span: DiarySpan, meals: Meal[], now: Date, titleOf: (m: Meal) => string): string {
  const past = meals.filter((m) => new Date(m.eatenAt) <= now).sort((a, b) => b.eatenAt.localeCompare(a.eatenAt));
  const sum = (ms: Meal[]) => ms.reduce((s, m) => s + m.totalCarbs, 0);
  if (span === 'last') {
    const m = past[0];
    if (!m) return 'עוד אין ארוחות ביומן.';
    const at = new Date(m.eatenAt);
    const when = dayOf(at) === dayOf(now) ? `היום ב-${clock(at)}` : `ב-${at.getDate()}.${at.getMonth() + 1} ב-${clock(at)}`;
    return `הארוחה האחרונה: ${titleOf(m)}, ${when}. ${Math.round(m.totalCarbs)} גרם פחמימות${range([m])}.`;
  }
  if (span === 'week') {
    const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
    const ms = past.filter((m) => new Date(m.eatenAt) >= from);
    if (!ms.length) return 'אין ארוחות ביומן מהשבוע האחרון.';
    const days = new Set(ms.map((m) => dayOf(new Date(m.eatenAt)))).size;
    if (days === 1) return `בשבוע האחרון נרשם יום אחד: ${count(ms.length)}, ${Math.round(sum(ms))} גרם פחמימות.`;
    return `בשבוע האחרון נרשמו ${count(ms.length)} ב-${days} ימים. בממוצע ${Math.round(sum(ms) / days)} גרם פחמימות ביום שנרשם.`;
  }
  const ms = past.filter((m) => dayOf(new Date(m.eatenAt)) === dayOf(now));
  return ms.length ? `היום נרשמו ${count(ms.length)}, ${Math.round(sum(ms))} גרם פחמימות${range(ms)}.` : 'עוד לא נרשמה ארוחה היום.';
}
