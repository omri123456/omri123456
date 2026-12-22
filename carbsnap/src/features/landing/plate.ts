import type { MealItem } from '../../domain/types';

/** The plate on the welcome page. A test checks these values against the database. */
const item = (foodId: string, nameHe: string, carbsPer100g: number, grams: number): MealItem => ({
  id: foodId, foodId, nameHe, carbsPer100g, grams, gramsLow: Math.round(grams * 0.85), gramsHigh: Math.round(grams * 1.15), confidence: 0.8, highFatOrProtein: false, editedByUser: false, source: 'tzameret',
});
export const HERO_PLATE = [item('56112528', 'ספגטי', 30.1, 180), item('74404038', 'רוטב עגבניות', 8.9, 90), item('14010119', 'פרמזן', 0.2, 13)];
