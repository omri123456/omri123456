import { formatCarbRange, summarize } from '../../domain/carbMath';
import { plateList, type PlateDraft } from '../../domain/plateDraft';
import type { Change } from '../../domain/talk';
import type { MealItem } from '../../domain/types';
import { ltr } from '../../ui/bidi';
import { shortName } from '../meal/mealView';

const list = (names: string[]) => (names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} ו${names[names.length - 1]}`);
export const nameOf = (i: MealItem) => i.seenAs?.trim() || shortName(i.nameHe);

export function totalText(d: PlateDraft): string {
  return `${Math.round(summarize(d.items).total)} גרם פחמימות`;
}

/** Says what changed on the plate, in the app's own words, and the total that came out of it. */
export function changeText(before: PlateDraft, after: PlateDraft, changes: Change[], added: Pick<PlateDraft, 'items' | 'unmatched'>): string {
  const was = plateList(before, nameOf);
  const set = changes.flatMap((c) => ('remove' in c ? [] : [`${was[c.item].name}, ${c.grams} גרם`]));
  const gone = changes.flatMap((c) => ('remove' in c ? [was[c.item].name] : []));
  const out: string[] = [];
  if (set.length) out.push(`עדכנתי: ${list(set)}.`);
  if (gone.length) out.push(`הורדתי: ${list(gone)}.`);
  if (added.items.length) out.push(`הוספתי: ${list(added.items.map((i) => `${nameOf(i)}, כ-${i.grams} גרם`))}.`);
  if (added.unmatched.length) out.push(`לא מצאתי במאגר: ${list(added.unmatched.map((u) => u.name))}. זה לא נספר.`);
  out.push(after.items.length ? `עכשיו ${totalText(after)}.` : 'הצלחת ריקה.');
  return out.join(' ');
}

/** Answers "how many carbs in…" without touching the plate. */
export function lookupText(found: Pick<PlateDraft, 'items' | 'unmatched'>): string {
  const lines = found.items.map((i) => {
    const s = summarize([i]);
    const range = formatCarbRange(s.low, s.high);
    return `${nameOf(i)}, ${i.grams} גרם: ${Math.round(s.total)} גרם פחמימות${range ? `, טווח ${ltr(range)}` : ''}.`;
  });
  if (found.unmatched.length) lines.push(`לא מצאתי במאגר: ${list(found.unmatched.map((u) => u.name))}.`);
  return lines.join('\n');
}
