import { newId } from '../domain/id';
import { cloud } from './client';
import type { Permission, Preset } from '../domain/access';
import { refusalText, type AuditRow, type Op, type ProfileRow, type Snapshot } from './rows';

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

/** Every diary this account can open now, with its version and whether something in it needs a look. */
export const fetchProfiles = () => rpc<ProfileRow[]>('my_profiles');
/** The diary as this person may see it. Null without access. */
export const fetchSnapshot = (patientId: string) => rpc<Snapshot | null>('read_profile', { p_patient: patientId });
/** Changes to access and to the medical settings, newest first. */
export async function fetchHistory(patientId: string): Promise<AuditRow[]> {
  return must(await cloud!.from('audit_events').select('id,actor,action,target,before,after,at').eq('patient_id', patientId).order('id', { ascending: false }).limit(200));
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
/** What a code would open, shown before the person agrees. */
export interface Offer { preset: Preset; permissions: Permission[]; until: string | null; people: { name: string; kind: 'child' | 'adult' }[] }
/** Without consent an adult gets the offer back, and the code stays good. */
export async function join(code: string, label = '', consent: string | null = null): Promise<{ patientId: string } | { offer: Offer }> {
  const r = await rpc<{ error?: string; patient_id: string } & Offer>('join_patient', { p_code: code, p_label: label, p_consent: consent });
  if (r.error === 'consent_needed') return { offer: r };
  if (r.error) throw new CloudError(r.error);
  return { patientId: r.patient_id };
}
export const signOut = async () => {
  photos.clear();
  await cloud?.auth.signOut({ scope: 'local' });
};
/** Ends every other phone and browser of this account. This one stays. */
export async function signOutOthers(): Promise<void> {
  const { error } = await cloud!.auth.signOut({ scope: 'others' });
  if (error) throw new CloudError('offline');
}
export const makeOp = <T extends object>(o: T) => ({ ...o, id: newId() });

/** What to tell the person when a call fails. */
export const problemText = (e: unknown) => refusalText(e instanceof CloudError ? e.code : 'failed');
/** Proves to our own server that a request comes from a signed-in phone. */
export const authHeader = async (): Promise<Record<string, string>> => {
  const token = (await cloud?.auth.getSession())?.data.session?.access_token;
  return token ? { authorization: `Bearer ${token}` } : {};
};
