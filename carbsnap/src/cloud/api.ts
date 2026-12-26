import { newId } from '../domain/id';
import { cloud } from './client';
import { refusalText, type LinkRole, type Op, type Snapshot } from './rows';

export class CloudError extends Error {
  constructor(public code: string) {
    super(code);
  }
}

interface Result { error: { message: string; code?: string } | null; status?: number; data?: unknown }

/** offline = worth trying again later. Anything else is the server's own answer. */
export function errorCode(r: Result): string | null {
  if (!r.error) return null;
  const s = r.status ?? 0;
  if (s === 401 || /jwt/i.test(r.error.message)) return 'signed_out';
  if (s === 0 || s === 408 || s === 429 || s >= 500 || /fetch|network|timeout/i.test(r.error.message)) return 'offline';
  if (r.error.code === 'P0001') return r.error.message;
  return r.error.code === '42501' ? 'not_allowed' : 'failed';
}
function must<T>(r: Result): T {
  const code = errorCode(r);
  if (code) throw new CloudError(code);
  return r.data as T;
}

export async function runOp(op: Op): Promise<string | null> {
  const db = cloud!;
  if (op.t === 'rpc') return errorCode(await db.rpc(op.fn, op.args));
  if (op.t === 'upsert') return errorCode(await db.from(op.table).upsert(op.row));
  if (op.t === 'update') return errorCode(await db.from(op.table).update(op.values).match(op.match));
  return errorCode(await db.from(op.table).delete().match(op.match));
}

export async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  return must<T>(await cloud!.rpc(fn, args));
}

/** Null when this account is no longer part of the diary. */
export async function fetchRev(patientId: string): Promise<number | null> {
  return must<{ rev: number }[]>(await cloud!.from('patients').select('rev').eq('id', patientId))[0]?.rev ?? null;
}

export async function fetchSnapshot(patientId: string): Promise<Snapshot | null> {
  const from = (t: string, cols = '*') => cloud!.from(t).select(cols);
  const [p, members, settings, meals, approvals, insulin, changes, saved] = await Promise.all([
    from('patients').eq('id', patientId),
    from('members').eq('patient_id', patientId).order('joined_at'),
    from('patient_settings').eq('patient_id', patientId),
    from('meals', 'id,eaten_at,total_carbs,bg_before,data').eq('patient_id', patientId).order('eaten_at', { ascending: false }).limit(500),
    from('dose_approvals').eq('patient_id', patientId).is('revoked_at', null).order('approved_at', { ascending: false }).limit(500),
    from('insulin_logs').eq('patient_id', patientId).order('given_at', { ascending: false }).limit(1000),
    from('meal_changes').eq('patient_id', patientId).order('changed_at', { ascending: false }).limit(500),
    from('saved_items').eq('patient_id', patientId),
  ]);
  const patient = must<Snapshot['patient'][]>(p)[0];
  if (!patient) return null;
  return {
    patient,
    members: must(members),
    settings: must<{ data: Snapshot['settings'] }[]>(settings)[0]?.data ?? null,
    meals: must(meals),
    approvals: must(approvals),
    insulin: must(insulin),
    changes: must(changes),
    saved: must(saved),
  };
}

// Photos are fetched one by one when they are shown.
const photos = new Map<string, Promise<string | null>>();
export function fetchPhoto(mealId: string): Promise<string | null> {
  let p = photos.get(mealId);
  if (!p) {
    p = (async () => (cloud ? (must<{ data: string }[]>(await cloud.from('meal_photos').select('data').eq('meal_id', mealId))[0]?.data ?? null) : null))();
    photos.set(mealId, p);
    p.then((v) => v ?? photos.delete(mealId), () => photos.delete(mealId));
  }
  return p.catch(() => null);
}
export const rememberPhoto = (mealId: string, data: string) => photos.set(mealId, Promise.resolve(data));

// Signing in --------------------------------------------------------------------

export interface Who { id: string; email: string | null; anonymous: boolean }
export async function whoAmI(): Promise<Who | null> {
  const u = (await cloud?.auth.getSession())?.data.session?.user;
  return u ? { id: u.id, email: u.email ?? null, anonymous: !!u.is_anonymous } : null;
}
export async function sendCode(email: string): Promise<void> {
  const { error } = await cloud!.auth.signInWithOtp({ email });
  if (error) throw new CloudError(error.status === 429 ? 'rate' : error.status === 400 || error.status === 422 ? 'bad_email' : 'offline');
}
export async function confirmCode(email: string, token: string): Promise<void> {
  const { error } = await cloud!.auth.verifyOtp({ email, token, type: 'email' });
  if (error) throw new CloudError(error.status === 403 || error.status === 400 ? 'bad_otp' : error.status === 429 ? 'rate' : 'offline');
}
export async function ensurePhoneSession(): Promise<void> {
  if (await whoAmI()) return;
  const { error } = await cloud!.auth.signInAnonymously();
  if (error) throw new CloudError(error.status === 429 ? 'too_many' : 'offline');
}
export async function myDiary(): Promise<{ patientId: string; role: LinkRole } | null> {
  const me = await whoAmI();
  if (!me) return null;
  const rows = must<{ patient_id: string; role: LinkRole }[]>(await cloud!.from('members').select('patient_id,role').eq('user_id', me.id).order('joined_at').limit(1));
  return rows[0] ? { patientId: rows[0].patient_id, role: rows[0].role } : null;
}
export async function join(code: string, label = ''): Promise<{ patientId: string; role: LinkRole }> {
  const r = await rpc<{ error?: string; patient_id: string; role: LinkRole }>('join_patient', { p_code: code, p_label: label });
  if (r.error) throw new CloudError(r.error);
  return { patientId: r.patient_id, role: r.role };
}
export const signOut = async () => {
  photos.clear();
  await cloud?.auth.signOut({ scope: 'local' });
};
export const makeOp = <T extends object>(o: T) => ({ ...o, id: newId() });

/** What to tell the person when a call fails. */
export const problemText = (e: unknown) => refusalText(e instanceof CloudError ? e.code : 'failed');
/** Proves to our own server that a request comes from a signed-in phone. */
export const authHeader = async (): Promise<Record<string, string>> => {
  const token = (await cloud?.auth.getSession())?.data.session?.access_token;
  return token ? { authorization: `Bearer ${token}` } : {};
};
