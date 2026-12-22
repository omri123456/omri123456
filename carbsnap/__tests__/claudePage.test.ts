import raw from '../src/data/tzameret.json';
import { fromTzameret, searchFoods, type TzameretRow } from '../src/domain/foodSearch';
import { recognizeWith, type Ask } from '../src/domain/recognition';
import { pageErrorCode, photoBlob } from '../src/features/recognize/claudePage';

const foods = (raw as unknown as TzameretRow[]).map(fromTzameret);
const find = (q: string) => searchFoods(foods, q, 10);
const rice = { name_he: 'אורז לבן', name_en: 'white rice', search_he: ['אורז לבן מבושל'], grams: 150, grams_low: 145, grams_high: 200, confidence: 0.8 };
const answers = (...replies: unknown[]): Ask => async () => replies.shift();

it('keeps only a food that was offered, and never a carb value from the answer', async () => {
  const id = find('אורז לבן מבושל')[0].id;
  const r = await recognizeWith(answers({ title_he: 'אורז', items: [{ ...rice, carbs: 999 }] }, { picks: [{ item: 0, food_id: id, carbs: 999 }] }), find);
  expect(r.items).toEqual([{ name: 'אורז לבן', grams: 150, gramsLow: 120, gramsHigh: 200, confidence: 0.8, foodId: id }]);
  const made = await recognizeWith(answers({ items: [rice] }, { picks: [{ item: 0, food_id: 'tz:made-up' }, null, { item: 7, food_id: id }] }), find);
  expect(made.items[0].foodId).toBeNull();
});
it('a broken answer is an error, not an empty plate', async () => {
  for (const bad of [null, {}, { items: 'none' }, { items: [{ name_he: 'אורז' }] }]) await expect(recognizeWith(answers(bad), find)).rejects.toThrow('no_answer');
  expect((await recognizeWith(answers({ items: [] }), find)).items).toEqual([]);
});
it('foods stay on the list when matching gives nothing', async () => {
  for (const bad of [null, {}, { picks: 'x' }]) expect((await recognizeWith(answers({ items: [rice] }, bad), find)).items[0]).toMatchObject({ grams: 150, foodId: null });
});
it('explains why Claude did not answer', () => {
  expect(pageErrorCode({ code: 'not_granted' })).toBe('not_allowed');
  expect(pageErrorCode({ code: 'rate_limited', reason: 'usage_limit' })).toBe('usage_limit');
  expect(pageErrorCode({ code: 'something_new' })).toBe('failed');
  expect(pageErrorCode(new Error('no_answer'))).toBe('no_answer');
});
it('decodes only photos', () => {
  expect(photoBlob('data:image/jpeg;base64,AAAA')).toMatchObject({ size: 3, type: 'image/jpeg' });
  expect(() => photoBlob('data:text/html;base64,AAAA')).toThrow('bad_image');
});
