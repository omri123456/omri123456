import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState as NativeAppState, Platform } from 'react-native';
import { CloudError, fetchRev, fetchSnapshot, makeOp, myDiary, rememberPhoto, rpc, runOp, signOut, whoAmI } from '../cloud/api';
import { cloud } from '../cloud/client';
import { mealKey, mealOps, mergeMeals, refusalText, type LinkRole, type Member, type Op, type Snapshot } from '../cloud/rows';
import type { DemoWeek } from '../demo/demoWeek';
import { approveDose, markGiven } from '../domain/dose';
import { settle, withChanges } from '../domain/history';
import { newId } from '../domain/id';
import type { ClinicVisit, Food, GlucoseReading, Meal, PatientSettings, Profile, SavedMeal } from '../domain/types';

export interface Link {
  patientId: string;
  userId: string;
  role: LinkRole;
  owner: boolean;
}

export interface AppState {
  profile: Profile | null;
  settings: PatientSettings | null;
  foods: Food[];
  meals: Meal[];
  savedMeals: SavedMeal[];
  clinicVisit: ClinicVisit | null;
  readings: GlucoseReading[];
  /** True while the sample week is loaded; the UI labels everything as sample data. */
  isDemo: boolean;
  /** Which side of the family screen is open when both share one device. Linked phones have one fixed side. */
  view: 'parent' | 'child' | null;
  /** The shared diary this phone belongs to. Null: everything stays on this device. */
  link: Link | null;
  members: Member[];
  /** Changes made here that the server hasn't confirmed yet. */
  outbox: Op[];
}

const EMPTY: AppState = {
  profile: null, settings: null, foods: [], meals: [], savedMeals: [], clinicVisit: null, readings: [], isDemo: false, view: null, link: null, members: [], outbox: [],
};
const KEY = 'carbsnap:v1';
const POLL_MS = 15_000;
/** A child's phone shows an approved amount only if it checked with the server this recently. */
const FRESH_MS = 60_000;
export const CONSENT_VERSION = '2026-12-22';

export { newId };

interface Sync {
  at: number | null;
  problem: 'offline' | 'signed_out' | null;
}

interface Store {
  ready: boolean;
  state: AppState;
  sync: Sync;
  /** Something the person must know, e.g. an injection the server refused to record. */
  notice: string | null;
  clearNotice: () => void;
  completeOnboarding: (profile: Profile, settings: PatientSettings) => void;
  updateSettings: (settings: PatientSettings) => void;
  updateProfile: (profile: Profile) => void;
  addFood: (food: Omit<Food, 'id'>) => Food;
  removeFood: (id: string) => void;
  saveMeal: (meal: Meal) => void;
  deleteMeal: (id: string) => void;
  /** `rechecked`: a low was on the screen and `bg` was typed after it. Approving waits for the server, so a parent knows it really reached the child. Resolves to a problem to show, or null. */
  approve: (meal: Meal, units: number, calculated: number | null, bg: number | null, alsoGiven: boolean, rechecked: boolean) => Promise<string | null>;
  revoke: (meal: Meal) => Promise<string | null>;
  /** Works offline: what was injected is kept and sent later. */
  given: (meal: Meal, latestBg: number | null) => void;
  addSavedMeal: (m: Omit<SavedMeal, 'id'>) => void;
  removeSavedMeal: (id: string) => void;
  setClinicVisit: (v: ClinicVisit | null) => void;
  setView: (view: 'parent' | 'child') => void;
  loadDemo: (week: DemoWeek) => void;
  resetAll: () => void;
  /** Turns the diary on this device into a shared one. */
  shareDiary: () => Promise<void>;
  /** Opens a diary this account already belongs to, replacing what is on this device. */
  openDiary: (patientId: string, role: LinkRole) => Promise<void>;
  refresh: () => Promise<void>;
}

const Ctx = createContext<Store | null>(null);

function applySnapshot(s: AppState, snap: Snapshot): AppState {
  if (!s.link || s.link.patientId !== snap.patient.id) return s;
  const pending = new Set(s.outbox.map((o) => o.key));
  const role = s.link.role === 'guardian' ? 'parent' : s.link.role === 'self' ? 'adult' : 'kid';
  return {
    ...s,
    link: { ...s.link, owner: snap.patient.owner_id === s.link.userId },
    members: snap.members,
    profile: {
      disclaimerAcceptedAt: s.profile?.disclaimerAcceptedAt ?? new Date().toISOString(),
      showGlucose: s.profile?.showGlucose,
      role,
      displayName: pending.has('profile') ? (s.profile?.displayName ?? '') : snap.patient.display_name,
    },
    settings: pending.has('settings') ? s.settings : (snap.settings ?? s.settings),
    clinicVisit: pending.has('clinic') ? s.clinicVisit : snap.patient.clinic,
    meals: mergeMeals(s.meals, snap, s.outbox),
    foods: pending.has('saved') ? s.foods : snap.saved.filter((x) => x.kind === 'food').map((x) => x.data as Food),
    savedMeals: pending.has('saved') ? s.savedMeals : snap.saved.filter((x) => x.kind === 'meal').map((x) => x.data as SavedMeal),
  };
}

/** Where the app opens once a profile exists. The welcome screen is gone by then, so it cannot navigate itself. */
export const firstScreen: { path: '/' | '/capture' } = { path: '/' };

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(EMPTY);
  const [ready, setReady] = useState(false);
  const [sync, setSync] = useState<Sync>({ at: null, problem: null });
  const [notice, setNotice] = useState<string | null>(null);
  const loaded = useRef(false);
  /** Always the newest state, for work that runs between renders. */
  const latest = useRef(state);

  const update = useCallback((fn: (s: AppState) => AppState) => {
    latest.current = fn(latest.current);
    setState(latest.current);
  }, []);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (raw) update(() => ({ ...EMPTY, ...JSON.parse(raw) }));
      })
      .catch(() => {})
      .finally(() => {
        loaded.current = true;
        setReady(true);
      });
  }, [update]);

  useEffect(() => {
    if (loaded.current) AsyncStorage.setItem(KEY, JSON.stringify(state)).catch(() => {});
  }, [state]);

  // Syncing ---------------------------------------------------------------------

  const rev = useRef<number | null>(null);
  const running = useRef<Promise<void> | null>(null);
  const again = useRef(false);

  const pass = useCallback(async () => {
    const link = latest.current.link;
    if (!cloud || !link) return;
    const me = await whoAmI();
    if (!me || me.id !== link.userId) return setSync((x) => ({ ...x, problem: 'signed_out' }));
    let refused = false;
    // 1. Send what is waiting, in order. Stop at the first one that can't get through.
    for (;;) {
      const op = latest.current.outbox[0];
      if (!op || latest.current.link?.patientId !== link.patientId) break;
      const code = await runOp(op);
      if (code === 'offline' || code === 'signed_out') return setSync((x) => ({ ...x, problem: code }));
      update((s) => ({ ...s, outbox: s.outbox.filter((o) => o.id !== op.id) }));
      if (code) {
        refused = true;
        const injected = op.t === 'rpc' && op.fn === 'log_given';
        setNotice(injected ? `ההזרקה לא נרשמה ביומן המשותף. ${refusalText(code)} מעדכנים את ההורים מה הוזרק.` : `השינוי לא נשמר. ${refusalText(code)}`);
      }
    }
    // 2. Fetch only if something changed.
    try {
      const r = await fetchRev(link.patientId);
      const snap = r == null ? null : r === rev.current && !refused ? undefined : await fetchSnapshot(link.patientId);
      if (latest.current.link?.patientId !== link.patientId) return;
      if (snap === null) {
        // Removed from the diary, or it was deleted. Nothing of it stays on this phone.
        await signOut();
        update(() => EMPTY);
        setNotice('המכשיר הזה כבר לא מחובר ליומן המשותף.');
        return;
      }
      if (snap) {
        rev.current = snap.patient.rev;
        update((s) => applySnapshot(s, snap));
      }
      setSync({ at: Date.now(), problem: null });
    } catch (e) {
      setSync((x) => ({ ...x, problem: e instanceof CloudError && e.code === 'signed_out' ? 'signed_out' : 'offline' }));
    }
  }, [update]);

  /** One pass at a time. A request during a pass runs one more after it. */
  const refresh = useCallback((): Promise<void> => {
    if (running.current) {
      again.current = true;
      return running.current;
    }
    running.current = (async () => {
      do {
        again.current = false;
        await pass().catch(() => setSync((x) => ({ ...x, problem: 'offline' })));
      } while (again.current);
    })().finally(() => {
      running.current = null;
    });
    return running.current;
  }, [pass]);

  const patientId = state.link?.patientId ?? null;
  useEffect(() => {
    if (!cloud || !patientId || !ready) return;
    rev.current = null;
    refresh();
    const t = setInterval(refresh, POLL_MS);
    const sub = NativeAppState.addEventListener('change', (s) => s === 'active' && refresh());
    const web = Platform.OS === 'web' ? window : null;
    web?.addEventListener('online', refresh);
    const channel = cloud.channel(`diary:${patientId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'patients', filter: `id=eq.${patientId}` }, () => refresh())
      .subscribe();
    return () => {
      clearInterval(t);
      sub.remove();
      web?.removeEventListener('online', refresh);
      cloud?.removeChannel(channel);
    };
  }, [patientId, ready, refresh]);

  // Actions -----------------------------------------------------------------------

  const store = useMemo<Store>(() => {
    type NewOp = Parameters<typeof makeOp>[0];
    /** Changes the screen now and, in a shared diary, queues the same change for the server. */
    const change = (fn: (s: AppState) => AppState, ops: (link: Link, before: AppState) => NewOp[] = () => []) => {
      update((s) => {
        const next = fn(s);
        return s.link ? { ...next, outbox: [...next.outbox, ...ops(s.link, s).map((o) => makeOp(o) as Op)] } : next;
      });
      if (latest.current.link) refresh();
    };
    const putMeal = (s: AppState, meal: Meal): AppState => ({
      ...s,
      meals: [...s.meals.filter((m) => m.id !== meal.id), meal].sort((a, b) => b.eatenAt.localeCompare(a.eatenAt)),
    });
    const saved = (link: Link, kind: 'food' | 'meal', data: Food | SavedMeal) => [{ t: 'upsert', key: 'saved', table: 'saved_items', row: { patient_id: link.patientId, kind, id: data.id, data } }];
    const unsaved = (link: Link, kind: 'food' | 'meal', id: string) => [{ t: 'delete', key: 'saved', table: 'saved_items', match: { patient_id: link.patientId, kind, id } }];

    /** Sends one decision straight to the server and waits for its answer. */
    const decide = async (fn: string, args: (link: Link) => Record<string, unknown>): Promise<string | null> => {
      await refresh();
      const link = latest.current.link!;
      if (latest.current.outbox.length) return refusalText('offline');
      try {
        await rpc(fn, args(link));
      } catch (e) {
        await refresh();
        return refusalText(e instanceof CloudError ? e.code : 'offline');
      }
      await refresh();
      return null;
    };

    return {
      ready,
      state,
      sync,
      notice,
      clearNotice: () => setNotice(null),
      completeOnboarding: (profile, settings) => update((s) => ({ ...s, profile, settings })),
      updateSettings: (settings) => change((s) => ({ ...s, settings }), (l) => [{ t: 'upsert', key: 'settings', table: 'patient_settings', row: { patient_id: l.patientId, data: settings } }]),
      updateProfile: (profile) =>
        change((s) => ({ ...s, profile }), (l, s) => (profile.displayName === s.profile?.displayName ? [] : [{ t: 'update', key: 'profile', table: 'patients', values: { display_name: profile.displayName }, match: { id: l.patientId } }])),
      addFood: (food) => {
        const f = { ...food, id: newId() };
        // A child's own food stays on the child's phone; the meal it was used in carries its values.
        change((s) => ({ ...s, foods: [...s.foods, f] }), (l) => (l.role === 'child' ? [] : saved(l, 'food', f)));
        return f;
      },
      removeFood: (id) => change((s) => ({ ...s, foods: s.foods.filter((f) => f.id !== id) }), (l) => unsaved(l, 'food', id)),
      saveMeal: (meal) => {
        if (meal.photoUri?.startsWith('data:')) rememberPhoto(meal.id, meal.photoUri);
        change((s) => putMeal(s, withChanges(s.meals.find((m) => m.id === meal.id), meal, audienceOf(s) !== 'child', new Date())), (l, s) => mealOps(l.patientId, l.role, s.meals.find((m) => m.id === meal.id), meal));
      },
      deleteMeal: (id) =>
        change((s) => ({ ...s, meals: s.meals.filter((m) => m.id !== id) }), (l) => [{ t: 'rpc', key: mealKey(id), fn: 'delete_meal', args: { p_patient: l.patientId, p_meal: id } }]),
      approve: async (meal, units, calculated, bg, alsoGiven, rechecked) => {
        const now = new Date();
        if (!latest.current.link) {
          const approved = approveDose(bg == null ? meal : withChanges(meal, { ...meal, bgBefore: bg }, true, now), units, calculated, now);
          update((s) => { const t = putMeal(s, alsoGiven ? markGiven(approved, now, bg) : approved); return rechecked ? { ...t, meals: settle(t.meals) } : t; });
          return null;
        }
        const problem = await decide('approve_dose', (l) => ({ p_patient: l.patientId, p_meal: meal.id, p_units: units, p_carbs: meal.totalCarbs, p_calculated: calculated, p_bg: bg, p_rechecked: rechecked }));
        if (problem || !alsoGiven) return problem;
        return decide('log_given', (l) => ({ p_patient: l.patientId, p_meal: meal.id, p_units: units, p_at: new Date().toISOString() }));
      },
      revoke: async (meal) => {
        if (latest.current.link) return decide('revoke_dose', (l) => ({ p_patient: l.patientId, p_meal: meal.id }));
        update((s) => putMeal(s, { ...meal, dose: null }));
        return null;
      },
      given: (meal, latestBg) => {
        const done = markGiven(meal, new Date(), latestBg);
        if (done === meal) return;
        change((s) => putMeal(s, done), (l) => [{ t: 'rpc', key: mealKey(meal.id), fn: 'log_given', args: { p_patient: l.patientId, p_meal: meal.id, p_units: done.mealInsulin, p_at: done.insulinGivenAt } }]);
      },
      addSavedMeal: (m) => {
        const x = { ...m, id: newId() };
        change((s) => ({ ...s, savedMeals: [...s.savedMeals, x] }), (l) => (l.role === 'child' ? [] : saved(l, 'meal', x)));
      },
      removeSavedMeal: (id) => change((s) => ({ ...s, savedMeals: s.savedMeals.filter((m) => m.id !== id) }), (l) => unsaved(l, 'meal', id)),
      setClinicVisit: (clinicVisit) => change((s) => ({ ...s, clinicVisit }), (l) => [{ t: 'update', key: 'clinic', table: 'patients', values: { clinic: clinicVisit }, match: { id: l.patientId } }]),
      setView: (view) => update((s) => ({ ...s, view })),
      loadDemo: (w) => update(() => ({ ...EMPTY, profile: w.profile, settings: w.settings, meals: w.meals, readings: w.readings, clinicVisit: w.clinicVisit, isDemo: true })),
      resetAll: () => {
        update(() => EMPTY);
        signOut().catch(() => {});
      },
      shareDiary: async () => {
        const s = latest.current;
        const me = await whoAmI();
        if (!me || me.anonymous) throw new CloudError('signed_out');
        if (!s.profile || !s.settings || s.isDemo) throw new CloudError('failed');
        const role: LinkRole = s.profile.role === 'adult' ? 'self' : 'guardian';
        const patientId = await rpc<string>('create_patient', { p_name: s.profile.displayName, p_role: role, p_settings: s.settings, p_consent: CONSENT_VERSION });
        const link: Link = { patientId, userId: me.id, role, owner: true };
        for (const m of s.meals) if (m.photoUri?.startsWith('data:')) rememberPhoto(m.id, m.photoUri);
        const ops: NewOp[] = [
          ...s.meals.flatMap((m) => mealOps(patientId, role, undefined, m)),
          ...s.foods.flatMap((f) => saved(link, 'food', f)),
          ...s.savedMeals.flatMap((m) => saved(link, 'meal', m)),
          ...(s.clinicVisit ? [{ t: 'update', key: 'clinic', table: 'patients', values: { clinic: s.clinicVisit }, match: { id: patientId } }] : []),
        ];
        update((x) => ({ ...x, link, view: null, outbox: ops.map((o) => makeOp(o) as Op) }));
      },
      openDiary: async (patientId, role) => {
        const me = await whoAmI();
        const snap = me && (await fetchSnapshot(patientId));
        if (!me || !snap) throw new CloudError('not_allowed');
        update(() => applySnapshot({ ...EMPTY, link: { patientId, userId: me.id, role, owner: false } }, snap));
        setSync({ at: Date.now(), problem: null });
      },
      refresh,
    };
  }, [ready, state, sync, notice, update, refresh]);

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore outside StoreProvider');
  return s;
}

/** Families have a parent side and a child side. An adult patient has one screen with both. */
export const useAudience = () => audienceOf(useStore().state);
function audienceOf(state: AppState): 'parent' | 'child' | 'adult' {
  if (state.link) return state.link.role === 'guardian' ? 'parent' : state.link.role === 'self' ? 'adult' : 'child';
  const role = state.profile?.role;
  if (role === 'adult' || !role) return 'adult';
  return state.view ?? (role === 'parent' ? 'parent' : 'child');
}

/** False when a linked phone hasn't heard from the server lately, so an approval it shows may have been cancelled. */
export function useIsFresh(): boolean {
  const { state, sync } = useStore();
  return !state.link || (sync.at != null && Date.now() - sync.at < FRESH_MS);
}

export { myDiary };
