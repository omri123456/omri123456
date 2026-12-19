import { useEffect, useMemo, useState } from 'react';
import { fromTzameret, type CatalogFood, type TzameretRow } from '../domain/foodSearch';
import type { Food } from '../domain/types';

let cache: CatalogFood[] | null = null;
let pending: Promise<CatalogFood[]> | null = null;

/** Tzameret is ~0.9 MB, so it loads on first use rather than with the app. */
export function loadTzameret(): Promise<CatalogFood[]> {
  if (cache) return Promise.resolve(cache);
  pending ??= import('./tzameret.json').then((m) => {
    const rows = ((m as { default?: unknown }).default ?? m) as TzameretRow[];
    cache = rows.map(fromTzameret);
    return cache;
  });
  return pending;
}

export async function loadTzameretRows(): Promise<TzameretRow[]> {
  const m = await import('./tzameret.json');
  return ((m as { default?: unknown }).default ?? m) as TzameretRow[];
}

export function userFoodToCatalog(f: Food): CatalogFood {
  return {
    id: f.id,
    nameHe: f.nameHe,
    nameEn: f.nameEn ?? '',
    carbsPer100g: f.carbsPer100g,
    fiber: null,
    fat: f.fat ?? null,
    protein: null,
    portions: f.portions ?? [],
    source: f.source === 'label' ? 'label' : 'user',
  };
}

/** The user's own foods first, then Tzameret. `ready` is false until Tzameret has loaded. */
export function useCatalog(userFoods: Food[]): { foods: CatalogFood[]; ready: boolean } {
  const [tz, setTz] = useState<CatalogFood[] | null>(cache);
  useEffect(() => {
    if (!tz) loadTzameret().then(setTz).catch(() => setTz([]));
  }, [tz]);
  const foods = useMemo(() => [...userFoods.map(userFoodToCatalog), ...(tz ?? [])], [userFoods, tz]);
  return { foods, ready: tz != null };
}

export const SOURCE_LABEL_HE: Record<CatalogFood['source'], string> = {
  tzameret: 'צמרת, משרד הבריאות',
  label: 'מתווית המוצר',
  user: 'הוזן ידנית',
};
