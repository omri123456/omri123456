jest.mock('../src/cloud/api', () => ({ authHeader: async () => ({}) }));
import raw from '../src/data/tzameret.json';
import { fromTzameret, type TzameretRow } from '../src/domain/foodSearch';
import { toRecognized } from '../src/features/recognize/recognize';

const foods = (raw as unknown as TzameretRow[]).map(fromTzameret);
const it0 = { name: 'אורז', grams: 158, gramsLow: 120, gramsHigh: 200, confidence: 0.5 };

it('reads carbs from the database by id and keeps the photo’s weight and doubt', () => {
  const rice = foods.find((f) => f.nameHe === 'אורז לבן, מבושל, ללא תוספת שומן בבישול')!;
  const r = toRecognized({ title: 'אורז', items: [{ ...it0, foodId: rice.id, carbsPer100g: 999 } as never] }, foods);
  expect(r.items[0]).toMatchObject({ carbsPer100g: 27.8, grams: 158, gramsHigh: 200, confidence: 0.5, source: 'tzameret' });
});
it('never drops a food it could not match', () => {
  const r = toRecognized({ items: [{ ...it0, foodId: null }, { ...it0, foodId: 'tz:nope' }] }, foods);
  expect(r.items).toEqual([]);
  expect(r.unmatched.map((u) => u.name)).toEqual(['אורז', 'אורז']);
});
