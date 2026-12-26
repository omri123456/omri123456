import type { Member } from '../../cloud/rows';
import { isPatientPhone } from '../../domain/access';
import { glucoseBand, isLow } from '../../domain/glucose';
import type { MealLoop } from '../../domain/mealLoop';
import type { GlucoseUnit, Meal, MealChange } from '../../domain/types';
import { formatGlucose } from '../../domain/units';
import { BAND_LABEL_HE } from '../../ui/GlucoseValue';
import { timeLabel } from '../meal/mealView';

const at = (d: Date) => timeLabel(d.toISOString());

/** The state of one meal in a headline and a line. States facts only; a missing entry is a question, never a fault. */
export function loopText(loop: MealLoop, who: { name: string; self: boolean }, unit: GlucoseUnit): { title: string; text: string | null } {
  const { insulin, after } = loop;
  if (insulin.state === 'waiting') return { title: who.self ? 'כמה להזריק?' : `${who.name} מחכה לאישור`, text: null };
  if (insulin.state === 'approved') return { title: 'מחכים להזרקה', text: null };
  if (insulin.state === 'ask') return { title: 'האינסולין הוזרק?', text: 'עוד לא נרשם אינסולין לארוחה הזו.' };
  if (insulin.state === 'unlogged') return { title: 'חסר רישום אינסולין', text: null };
  const eaten = insulin.state === 'given' && insulin.units > 0 ? 'נאכל והוזרק' : 'נאכל, בלי אינסולין';
  if (after.state === 'due') return { title: eaten, text: 'אפשר לרשום עכשיו את הסוכר שאחרי האוכל.' };
  if (after.state === 'early') return { title: eaten, text: `הסוכר שאחרי האוכל: מ-${at(after.from)}.` };
  // A low is not a tidy ending: the meal is recorded, and the alert above it leads.
  if (after.state === 'known') return { title: isLow(after.mgdl) ? eaten : 'הארוחה נסגרה', text: `אחרי האוכל: ${formatGlucose(after.mgdl, unit)}, ${BAND_LABEL_HE[glucoseBand(after.mgdl)]}.` };
  return { title: 'הארוחה נסגרה', text: null };
}

export const lateText = (loop: MealLoop) =>
  loop.late && loop.insulin.state === 'given' ? `אוכל עשיר בשומן או בחלבון יכול להעלות את הסוכר גם מאוחר יותר. שווה להסתכל שוב בין ${at(loop.late.from)} ל-${at(loop.late.until)}.` : null;

type Person = Pick<Member, 'user_id' | 'preset' | 'label'>;
/** "מהטלפון של סבתא", or null when this phone may not know who it was. */
function fromPhone(userId: string | null | undefined, members: Person[], me: string | undefined, child: string): string | null {
  const m = userId ? members.find((x) => x.user_id === userId) : undefined;
  if (!m) return null;
  if (m.user_id === me) return 'מהטלפון הזה';
  return `מהטלפון של ${isPatientPhone(m.preset) || m.preset === 'self' ? child : m.label || 'מבוגר אחר'}`;
}

/** Whose phone the injection was logged from, when that is known and useful. */
export function loggedBy(meal: Meal, members: Person[], me: string | undefined, child: string): string | null {
  const from = fromPhone(meal.insulinLoggedBy, members, me, child);
  return from && `נרשם ${from}`;
}

/** One replaced value, as a full sentence: what it was, when it was changed, and from whose phone. */
export function changeLine(x: MealChange, unit: GlucoseUnit, child: string, members: Person[] = [], me?: string): string {
  const was = x.what === 'insulin' ? `אינסולין ${x.value} יח׳` : `סוכר ${x.what === 'before' ? 'לפני' : 'אחרי'} ${formatGlucose(x.value, unit)}`;
  // Without names there are only two sides: whoever may approve, and the child's screen on the same device.
  const from = fromPhone(x.by, members, me, child) ?? (x.byAdult ? 'על ידי מבוגר' : x.by ? null : `מהצד של ${child}`);
  return `${was}. שונה ב-${timeLabel(x.changedAt)}${from ? `, ${from}` : ''}.`;
}
