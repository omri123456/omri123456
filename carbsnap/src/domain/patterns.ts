import type { Meal } from './types';

/**
 * Read-only observations for the clinic conversation. Never dose advice.
 * A pattern is only reported when each group has enough meals with both readings.
 */
export const MIN_MEALS_PER_GROUP = 3;

export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'other';

export const SLOT_LABELS_HE: Record<MealSlot, string> = {
  breakfast: 'ארוחות בוקר',
  lunch: 'ארוחות צהריים',
  dinner: 'ארוחות ערב',
  other: 'ארוחות ביניים',
};

export function mealSlot(eatenAt: string): MealSlot {
  const h = new Date(eatenAt).getHours();
  if (h >= 5 && h < 11) return 'breakfast';
  if (h >= 11 && h < 16) return 'lunch';
  if (h >= 17 && h < 22) return 'dinner';
  return 'other';
}

export function rise(m: Meal): number | null {
  return m.bgBefore != null && m.bgAfter2h != null ? m.bgAfter2h - m.bgBefore : null;
}

export interface SlotStat {
  slot: MealSlot;
  count: number;
  medianRise: number;
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export function slotStats(meals: Meal[]): SlotStat[] {
  const groups = new Map<MealSlot, number[]>();
  for (const m of meals) {
    const r = rise(m);
    if (r == null) continue;
    const slot = mealSlot(m.eatenAt);
    groups.set(slot, [...(groups.get(slot) ?? []), r]);
  }
  return [...groups.entries()]
    .filter(([, rs]) => rs.length >= MIN_MEALS_PER_GROUP)
    .map(([slot, rs]) => ({ slot, count: rs.length, medianRise: Math.round(median(rs)) }));
}

export interface Observation {
  text: string;
  question: string;
}

/** Plain-language observations, phrased as things to ask the clinic about. */
export function observations(meals: Meal[], format: (mgdl: number) => string): Observation[] {
  const out: Observation[] = [];
  const stats = slotStats(meals).sort((a, b) => b.medianRise - a.medianRise);
  if (stats.length >= 2) {
    const top = stats[0];
    const bottom = stats[stats.length - 1];
    if (top.medianRise - bottom.medianRise >= 30) {
      out.push({
        text: `ב${SLOT_LABELS_HE[top.slot]} הסוכר עלה בשעתיים שאחרי בכ-${format(top.medianRise)} (חציון, ${top.count} ארוחות), ${
          bottom.medianRise >= 0 ? `לעומת עלייה של כ-${format(bottom.medianRise)}` : `ואילו ב${SLOT_LABELS_HE[bottom.slot]} הוא ירד בכ-${format(-bottom.medianRise)}`
        }${bottom.medianRise >= 0 ? ` ב${SLOT_LABELS_HE[bottom.slot]}` : ''}.`,
        question: `שאלה לביקורת: האם כדאי לבדוק את יחס הפחמימה של ${SLOT_LABELS_HE[top.slot]}?`,
      });
    }
  }
  const fat = meals.filter((m) => m.tags.includes('high_fat') || m.items.some((i) => i.highFatOrProtein));
  const fatRises = fat.map(rise).filter((r): r is number => r != null);
  if (fatRises.length >= MIN_MEALS_PER_GROUP) {
    out.push({
      text: `נרשמו ${fatRises.length} ארוחות עשירות בשומן או חלבון עם ערכים לפני ואחרי. ארוחות כאלה נוטות להעלות את הסוכר מאוחר יותר, כך שהערך אחרי שעתיים לא תמיד מראה את השיא.`,
      question: 'שאלה לביקורת: איך כדאי להתייחס לארוחות שומניות?',
    });
  }
  return out;
}
