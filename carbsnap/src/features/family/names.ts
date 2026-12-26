import type { AuditRow, Member } from '../../cloud/rows';
import { accessSummary, isPatientPhone, presetHe, type Permission, type Preset } from '../../domain/access';
import type { GlucoseUnit } from '../../domain/types';
import { formatGlucose } from '../../domain/units';

export interface Whose { name: string; kind: 'child' | 'adult' }
type Labelled = { preset: Preset; label: string };

/** What to call someone in the list: the name they gave, or what they are. */
export function personName(m: Labelled, whose: Whose): string {
  if (isPatientPhone(m.preset)) return `הטלפון של ${whose.name}`;
  return m.label || (m.preset === 'self' ? whose.name : presetHe(m.preset, whose.kind));
}

export const dayTime = (iso: string) => new Date(iso).toLocaleString('he-IL', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
/** Midnight is the end of the day before it. */
export function untilDay(iso: string): string {
  const d = new Date(iso);
  if (d.getHours() || d.getMinutes()) return `עד ${dayTime(iso)}`;
  return `עד סוף ${new Date(d.getTime() - 1).toLocaleDateString('he-IL', { day: 'numeric', month: 'long' })}`;
}
export const untilText = (iso: string | null) => (iso ? untilDay(iso) : null);
export function seenText(iso: string | null, now: Date): string | null {
  if (!iso) return null;
  const min = Math.round((now.getTime() - new Date(iso).getTime()) / 60000);
  return min < 15 ? 'פעילות אחרונה: עכשיו' : `פעילות אחרונה: ${dayTime(iso)}`;
}

const SETTING_HE: Record<string, string> = {
  deliveryMethod: 'משאבה או עטים', pumpModel: 'דגם המשאבה', cgmModel: 'החיישן', insulinType: 'סוג האינסולין', icrSchedule: 'יחס אינסולין לפחמימות', isf: 'רגישות לאינסולין',
  targetBg: 'יעד הסוכר', insulinDurationHours: 'משך פעולת האינסולין', glucoseUnit: 'יחידות הסוכר', doseStep: 'המינון הקטן ביותר', maxDose: 'המינון המרבי',
};
const settingValue = (key: string, v: unknown, unit: GlucoseUnit): string | null =>
  v == null || v === '' ? 'ריק' : key === 'deliveryMethod' ? (v === 'pump' ? 'משאבה' : 'עטים') : key === 'icrSchedule' ? null : (key === 'isf' || key === 'targetBg') && typeof v === 'number' ? formatGlucose(v, unit) : String(v);

/** One event of the history, in words. People who left are named by what was written when they joined. */
export function eventText(e: AuditRow, all: AuditRow[], members: Member[], whose: Whose, unit: GlucoseUnit): { title: string; text: string } {
  const past = (id: string | null): Labelled | undefined => {
    const row = id ? (all.find((x) => x.target === id && (x.after ?? x.before)?.preset) ?? undefined) : undefined;
    return row && ((row.after ?? row.before) as unknown as Labelled);
  };
  const name = (id: string | null) => {
    const m = members.find((x) => x.user_id === id) ?? past(id);
    return m ? personName(m, whose) : null;
  };
  const what = (e.after ?? e.before) as { preset?: Preset; permissions?: Permission[]; until?: string | null } | null;
  const rights = what?.preset ? [accessSummary(what.preset, what.permissions ?? []), untilText(what.until ?? null)].filter(Boolean).join('. ') : '';
  const target = name(e.target) ?? (what?.preset ? personName({ preset: what.preset, label: (what as unknown as Labelled).label ?? '' }, whose) : 'מישהו');
  const by = name(e.actor);
  const when = [dayTime(e.at), by && e.actor !== e.target ? `על ידי ${by}` : null].filter(Boolean).join(', ');
  const line = (title: string, text = '') => ({ title, text: [text, when].filter(Boolean).join('. ') });
  switch (e.action) {
    case 'access.invited': return line(`נוצר קוד: ${presetHe(what!.preset!, whose.kind)}`, rights);
    case 'access.joined': return line(`נפתחה גישה: ${target}`, rights);
    case 'access.changed': return line(`הגישה השתנתה: ${target}`, rights);
    case 'access.ended': return line(`הגישה הסתיימה: ${target}`);
    case 'access.left': return line(`יציאה מהיומן: ${target}`);
    case 'settings.changed':
      return line('ההגדרות הרפואיות השתנו', Object.keys({ ...e.before, ...e.after }).map((k) => {
        const [was, now] = [settingValue(k, e.before?.[k], unit), settingValue(k, e.after?.[k], unit)];
        return `${SETTING_HE[k] ?? k}${was != null && now != null ? `: מ-${was} ל-${now}` : ''}`;
      }).join('. '));
    case 'profile.created': return line('היומן נפתח');
    case 'profile.renamed': return line('השם השתנה', `${e.after?.name || 'בלי שם'}`);
    case 'profile.exported': return line('כל הנתונים הורדו לקובץ');
    case 'consent.given': return line('הופעל זיהוי אוכל מתמונות');
    case 'consent.withdrawn': return line('כובה זיהוי אוכל מתמונות');
    default: return line('שינוי ביומן');
  }
}
