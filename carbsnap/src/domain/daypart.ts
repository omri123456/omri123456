export type Daypart = 'morning' | 'noon' | 'afternoon' | 'evening' | 'night';

/** The part of the day the screens dress for: greeting, question and picture. */
export function daypart(now: Date): Daypart {
  const h = now.getHours();
  if (h >= 5 && h < 11) return 'morning';
  if (h >= 11 && h < 15) return 'noon';
  if (h >= 15 && h < 18) return 'afternoon';
  if (h >= 18 && h < 22) return 'evening';
  return 'night';
}

export const GREETING_HE: Record<Daypart, string> = { morning: 'בוקר טוב', noon: 'צהריים טובים', afternoon: 'אחר צהריים טובים', evening: 'ערב טוב', night: 'לילה טוב' };
export const NEXT_MEAL_HE: Record<Daypart, string> = { morning: 'מה בארוחת הבוקר?', noon: 'מה בצהריים?', afternoon: 'משהו קטן עכשיו?', evening: 'מה בארוחת הערב?', night: 'אוכלים משהו?' };
