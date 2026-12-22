import rows from '../src/data/tzameret.json';
import { summarize } from '../src/domain/carbMath';
import { HERO_PLATE } from '../src/features/landing/plate';

const db = new Map((rows as unknown as [string, string, string, number][]).map((r) => [r[0], r]));

test('the welcome page shows real values from the database', () => {
  expect(db.size).toBe(4504);
  for (const i of HERO_PLATE) expect(db.get(i.foodId)?.[3]).toBe(i.carbsPer100g);
  expect(Math.round(summarize(HERO_PLATE).total)).toBe(62);
});
