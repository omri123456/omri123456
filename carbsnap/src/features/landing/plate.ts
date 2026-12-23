import type { Daypart } from '../../domain/daypart';
import type { MealItem } from '../../domain/types';

/** The plates on the welcome page. A test checks these values against the database. */
const item = (foodId: string, nameHe: string, carbsPer100g: number, grams: number): MealItem => ({
  id: foodId, foodId, nameHe, carbsPer100g, grams, gramsLow: Math.round(grams * 0.85), gramsHigh: Math.round(grams * 1.15), confidence: 0.8, highFatOrProtein: false, editedByUser: false, source: 'tzameret',
});
export const HERO_PLATE = [item('56112528', 'ספגטי', 30.1, 180), item('74404038', 'רוטב עגבניות', 8.9, 90), item('14010119', 'פרמזן', 0.2, 13)];

export interface Dish { title: string; photo: string; items: MealItem[] }
const SPAGHETTI: Dish = { title: 'ספגטי ברוטב עגבניות', photo: 'pasta', items: HERO_PLATE };

/** What is on the opening plate at each hour. */
export const DISHES: Record<Daypart, Dish> = {
  morning: { title: 'יוגורט, גרנולה ותותים', photo: 'granola', items: [item('57227000', 'גרנולה', 62, 40), item('11411409', 'יוגורט', 4.7, 200), item('63223020', 'תותים', 5.7, 60)] },
  noon: { title: 'שניצל עוף עם פסטה', photo: 'schnitzel', items: [item('56112528', 'פסטה', 30.1, 120), item('24126198', 'שניצל', 18.3, 146)] },
  afternoon: { title: 'טוסט עם ביצה ואבוקדו', photo: 'avocado', items: [item('51101009', 'לחם', 53.6, 68), item('63105010', 'אבוקדו', 1.8, 50), item('31103000', 'ביצה', 1.1, 50)] },
  evening: SPAGHETTI,
  night: SPAGHETTI,
};

/** Two meals that look nothing alike and bring almost the same carbs. */
export const PAIR: [Dish, Dish] = [
  { title: 'שני משולשי פיצה', photo: 'pizza', items: [item('58106159', 'פיצה', 29.6, 188)] },
  { title: 'סלט יווני ופיתה', photo: 'greek', items: [item('51140618', 'פיתה', 48.6, 100), item('75146008', 'סלט', 2.8, 190)] },
];
