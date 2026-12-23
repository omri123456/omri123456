import rows from '../src/data/tzameret.json';
import { summarize } from '../src/domain/carbMath';
import { DISHES, HERO_PLATE, PAIR } from '../src/features/landing/plate';

const db = new Map((rows as unknown as [string, string, string, number][]).map((r) => [r[0], r]));

test('the welcome page shows real values from the database', () => {
  expect(db.size).toBe(4504);
  for (const i of HERO_PLATE) expect(db.get(i.foodId)?.[3]).toBe(i.carbsPer100g);
  expect(Math.round(summarize(HERO_PLATE).total)).toBe(62);
});

test('every plate on the welcome page uses values from the database', () => {
  for (const d of [...Object.values(DISHES), ...PAIR]) for (const i of d.items) expect([i.nameHe, db.get(i.foodId)?.[3]]).toEqual([i.nameHe, i.carbsPer100g]);
});

test('the two meals in the guess really are almost the same', () => {
  expect(PAIR.map((d) => Math.round(summarize(d.items).total))).toEqual([56, 54]);
});
