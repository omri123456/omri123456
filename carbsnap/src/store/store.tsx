import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ClinicVisit, Food, GlucoseReading, Meal, PatientSettings, Profile, SavedMeal } from '../domain/types';
import { newId } from '../domain/id';
import type { DemoWeek } from '../demo/demoWeek';

/**
 * Phase-0 storage: everything stays on this device (localStorage on the web).
 * The Supabase step replaces this with the server, behind the same actions.
 */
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
  /** Which side of the family screen is open. Until phones are linked, both sides share this device. */
  view: 'parent' | 'child' | null;
}

const EMPTY: AppState = { profile: null, settings: null, foods: [], meals: [], savedMeals: [], clinicVisit: null, readings: [], isDemo: false, view: null };
const KEY = 'carbsnap:v1';

export { newId };

interface Store {
  ready: boolean;
  state: AppState;
  completeOnboarding: (profile: Profile, settings: PatientSettings) => void;
  updateSettings: (settings: PatientSettings) => void;
  updateProfile: (profile: Profile) => void;
  addFood: (food: Omit<Food, 'id'>) => Food;
  removeFood: (id: string) => void;
  saveMeal: (meal: Meal) => void;
  deleteMeal: (id: string) => void;
  addSavedMeal: (m: Omit<SavedMeal, 'id'>) => void;
  removeSavedMeal: (id: string) => void;
  setClinicVisit: (v: ClinicVisit | null) => void;
  setView: (view: 'parent' | 'child') => void;
  loadDemo: (week: DemoWeek) => void;
  resetAll: () => void;
}

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(EMPTY);
  const [ready, setReady] = useState(false);
  const loaded = useRef(false);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => {
        if (raw) setState({ ...EMPTY, ...JSON.parse(raw) });
      })
      .catch(() => {})
      .finally(() => {
        loaded.current = true;
        setReady(true);
      });
  }, []);

  useEffect(() => {
    if (loaded.current) AsyncStorage.setItem(KEY, JSON.stringify(state)).catch(() => {});
  }, [state]);

  const update = useCallback((fn: (s: AppState) => AppState) => setState(fn), []);

  const store = useMemo<Store>(
    () => ({
      ready,
      state,
      completeOnboarding: (profile, settings) => update((s) => ({ ...s, profile, settings })),
      updateSettings: (settings) => update((s) => ({ ...s, settings })),
      updateProfile: (profile) => update((s) => ({ ...s, profile })),
      addFood: (food) => {
        const f = { ...food, id: newId() };
        update((s) => ({ ...s, foods: [...s.foods, f] }));
        return f;
      },
      removeFood: (id) => update((s) => ({ ...s, foods: s.foods.filter((f) => f.id !== id) })),
      saveMeal: (meal) =>
        update((s) => ({ ...s, meals: [...s.meals.filter((m) => m.id !== meal.id), meal].sort((a, b) => b.eatenAt.localeCompare(a.eatenAt)) })),
      deleteMeal: (id) => update((s) => ({ ...s, meals: s.meals.filter((m) => m.id !== id) })),
      addSavedMeal: (m) => update((s) => ({ ...s, savedMeals: [...s.savedMeals, { ...m, id: newId() }] })),
      removeSavedMeal: (id) => update((s) => ({ ...s, savedMeals: s.savedMeals.filter((m) => m.id !== id) })),
      setClinicVisit: (clinicVisit) => update((s) => ({ ...s, clinicVisit })),
      setView: (view) => update((s) => ({ ...s, view })),
      loadDemo: (w) =>
        update(() => ({ ...EMPTY, profile: w.profile, settings: w.settings, meals: w.meals, readings: w.readings, clinicVisit: w.clinicVisit, isDemo: true })),
      resetAll: () => update(() => EMPTY),
    }),
    [ready, state, update],
  );

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore outside StoreProvider');
  return s;
}

/** Families have a parent side and a child side. An adult patient has one screen with both. */
export function useAudience(): 'parent' | 'child' | 'adult' {
  const { state } = useStore();
  const role = state.profile?.role;
  if (role === 'adult' || !role) return 'adult';
  return state.view ?? (role === 'parent' ? 'parent' : 'child');
}
