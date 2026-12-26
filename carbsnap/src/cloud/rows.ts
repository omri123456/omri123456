import type { Permission, Preset } from '../domain/access';
import type { ClinicVisit, Food, Meal, MealChange, PatientSettings, SavedMeal } from '../domain/types';

/** One person's access to this diary. */
export interface Member {
  grant_id: string;
  user_id: string;
  preset: Preset;
  permissions: Permission[];
  label: string;
  joined_at: string;
  until: string | null;
  /** Only for those who manage access. */
  seen_at: string | null;
}
/** One of the diaries this account can open. */
export interface ProfileRow {
  id: string;
  name: string;
  kind: 'child' | 'adult';
  preset: Preset;
  rev: number;
  owner: boolean;
  /** A low that stands now, in mg/dL. */
  low: number | null;
  /** A meal from the last hour has no approval yet. */
  waiting: boolean;
}
export interface AuditRow { id: number; actor: string | null; action: string; target: string | null; before: Record<string, unknown> | null; after: Record<string, unknown> | null; at: string }

/** A change waiting to reach the server. `key` names what it touches, so an older copy from the server can't undo it on screen. */
export type Op = { id: string; key: string } & (
  | { t: 'upsert'; table: string; row: Record<string, unknown> }
  | { t: 'update'; table: string; values: Record<string, unknown>; match: Record<string, unknown> }
  | { t: 'delete'; table: string; match: Record<string, unknown> }
  | { t: 'rpc'; fn: string; args: Record<string, unknown> }
);

export interface MealRow {
  id: string;
  eaten_at: string;
  total_carbs: number;
  bg_before: number | null;
  created_by?: string | null;
  data: Record<string, unknown>;
}
export interface ApprovalRow { meal_id: string; units: number; carbs: number; calculated: number | null; approved_at: string }
export interface InsulinRow { meal_id: string; meal_units: number | null; correction_units: number | null; given_at: string; logged_by?: string | null }
export interface ChangeRow { meal_id: string; what: MealChange['what']; value: number; happened_at: string; changed_at: string; changed_by?: string | null; by_adult: boolean; settled_at?: string | null }
export interface Snapshot {
  patient: { id: string; display_name: string; clinic: ClinicVisit | null; rev: number; owner_id: string; kind: 'child' | 'adult'; family_id: string };
  access: { grant_id: string; preset: Preset; permissions: Permission[]; until: string | null };
  /** Whether food photos and messages may be sent for recognition. */
  photos: boolean;
  members: Member[];
  /** Only what this person may see. */
  settings: Partial<PatientSettings> | null;
  meals: MealRow[];
  approvals: ApprovalRow[];
  insulin: InsulinRow[];
  changes: ChangeRow[];
  saved: { kind: 'food' | 'meal'; id: string; data: Food | SavedMeal }[];
}

/** Approvals, insulin and past values are left out on purpose: the server writes them itself, in its own checked functions. */
export function mealToRow(patientId: string, m: Meal) {
  const { id, eatenAt, totalCarbs, bgBefore, photoUri, dose: _d, mealInsulin: _m, correctionInsulin: _c, insulinGivenAt: _g, insulinLoggedBy: _b, createdBy: _w, changes: _x, ...rest } = m;
  return { patient_id: patientId, id, eaten_at: eatenAt, total_carbs: totalCarbs, bg_before: bgBefore, data: { ...rest, hasPhoto: !!photoUri } };
}

export function rowToMeal(r: MealRow, a: ApprovalRow | undefined, i: InsulinRow | undefined, changes?: ChangeRow[]): Meal {
  const { hasPhoto, ...rest } = r.data as { hasPhoto?: boolean };
  return {
    tags: [], note: '', items: [], carbsLow: r.total_carbs, carbsHigh: r.total_carbs, bgAfter2h: null, bgAfterAt: null,
    ...(rest as Partial<Meal>),
    id: r.id,
    eatenAt: new Date(r.eaten_at).toISOString(),
    totalCarbs: r.total_carbs,
    bgBefore: r.bg_before,
    photoUri: hasPhoto ? `remote:${r.id}` : undefined,
    dose: a ? { units: a.units, carbs: a.carbs, calculated: a.calculated, approvedAt: a.approved_at } : null,
    mealInsulin: i?.meal_units ?? null,
    correctionInsulin: i?.correction_units ?? null,
    insulinGivenAt: i?.given_at ?? null,
    insulinLoggedBy: i?.logged_by ?? null,
    createdBy: r.created_by ?? null,
    changes: changes?.map((x) => ({ what: x.what, value: x.value, at: x.happened_at, changedAt: new Date(x.changed_at).toISOString(), byAdult: x.by_adult, by: x.changed_by ?? null, settled: !!x.settled_at })),
  };
}

export const mealKey = (id: string) => `meal:${id}`;
export type NewOp = Op extends infer T ? (T extends Op ? Omit<T, 'id'> : never) : never;

/** What saving a meal means for the server. Insulin typed in the editor counts only from someone who may approve. */
export function mealOps(patientId: string, approves: boolean, prev: Meal | undefined, next: Meal): NewOp[] {
  const key = mealKey(next.id);
  const ops: NewOp[] = [{ t: 'upsert', key, table: 'meals', row: mealToRow(patientId, next) }];
  if (next.photoUri?.startsWith('data:') && next.photoUri !== prev?.photoUri)
    ops.push({ t: 'upsert', key, table: 'meal_photos', row: { patient_id: patientId, meal_id: next.id, data: next.photoUri } });
  const changed = (next.mealInsulin ?? null) !== (prev?.mealInsulin ?? null) || (next.correctionInsulin ?? null) !== (prev?.correctionInsulin ?? null);
  if (approves && changed)
    ops.push({ t: 'rpc', key, fn: 'log_insulin', args: { p_patient: patientId, p_meal: next.id, p_meal_units: next.mealInsulin, p_correction_units: next.correctionInsulin, p_at: next.insulinGivenAt ?? next.eatenAt } });
  return ops;
}

/** The server's meals, except those with a change of ours still on its way. */
export function mergeMeals(local: Meal[], snap: Pick<Snapshot, 'meals' | 'approvals' | 'insulin'> & Partial<Pick<Snapshot, 'changes'>>, outbox: Pick<Op, 'key'>[]): Meal[] {
  const pending = new Set(outbox.map((o) => o.key));
  const approvals = new Map(snap.approvals.map((a) => [a.meal_id, a]));
  const insulin = new Map(snap.insulin.map((i) => [i.meal_id, i]));
  const changes = new Map<string, ChangeRow[]>();
  for (const x of snap.changes ?? []) changes.set(x.meal_id, [x, ...(changes.get(x.meal_id) ?? [])]); // newest first on the server
  return [
    ...snap.meals.filter((r) => !pending.has(mealKey(r.id))).map((r) => rowToMeal(r, approvals.get(r.id), insulin.get(r.id), changes.get(r.id))),
    ...local.filter((m) => pending.has(mealKey(m.id))),
  ].sort((a, b) => b.eatenAt.localeCompare(a.eatenAt));
}

const REFUSAL_HE: Record<string, string> = {
  not_allowed: 'אין הרשאה לפעולה הזו.',
  not_approved: 'אין אישור בתוקף לכמות הזו.',
  meal_changed: 'הארוחה השתנתה בינתיים. בודקים אותה ומאשרים שוב.',
  already_given: 'כבר נרשם אינסולין לארוחה הזו.',
  low: 'הסוכר נמוך. קודם מטפלים בנמוך.',
  low_recent: 'בדקות האחרונות נרשם סוכר נמוך. מטפלים, מודדים שוב, ומעדכנים את הערך החדש.',
  over_max: 'הכמות מעל המינון המרבי שהוגדר.',
  no_meal: 'הארוחה הזו כבר לא קיימת.',
  bad_code: 'הקוד לא נכון או שפג תוקפו. מבקשים קוד חדש.',
  too_many: 'יותר מדי ניסיונות. מנסים שוב בעוד שעה.',
  sign_in_first: 'הקוד הזה הוא למבוגר. צריך להתחבר קודם עם מייל.',
  already: 'כבר יש לך גישה ליומן הזה.',
  owner: 'אי אפשר להסיר את מי שפתח את היומן.',
  bad_time: 'התאריך לא מתאים. בוחרים תאריך בין מחר לשנתיים מהיום.',
  already_measured: 'כבר נרשם סוכר אחרי הארוחה הזו.',
  too_many_profiles: 'הגעתם למספר המרבי של יומנים בחשבון אחד.',
  offline: 'אין חיבור לאינטרנט. מנסים שוב כשהחיבור חוזר.',
  signed_out: 'צריך להתחבר מחדש.',
  rate: 'נשלחו יותר מדי מיילים. מנסים שוב בעוד כמה דקות.',
  bad_otp: 'הקוד לא נכון או שפג תוקפו.',
  bad_email: 'כתובת המייל לא תקינה.',
};
export const refusalText = (code: string) => REFUSAL_HE[code] ?? 'משהו השתבש. מנסים שוב.';
