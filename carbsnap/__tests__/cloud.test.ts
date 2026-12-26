import { mealOps, mealToRow, mergeMeals, rowToMeal, type MealRow } from '../src/cloud/rows';
import { errorCode } from '../src/cloud/api';
import type { Meal } from '../src/domain/types';

jest.mock('../src/cloud/client', () => ({ cloud: null }));

const meal = (p: Partial<Meal> = {}): Meal => ({
  id: 'm', eatenAt: '2026-12-22T10:00:00.000Z', title: 'פסטה', items: [], totalCarbs: 60, carbsLow: 50, carbsHigh: 70, mealInsulin: null, correctionInsulin: null,
  bgBefore: 120, bgAfter2h: null, bgAfterAt: null, dose: null, insulinGivenAt: null, tags: ['exercise'], note: 'x', ...p,
});
const asRow = (m: Meal) => mealToRow('p', m) as unknown as MealRow;

describe('meals on the server', () => {
  it('come back as they were sent', () => {
    expect(rowToMeal(asRow(meal()), undefined, undefined)).toEqual({ ...meal(), photoUri: undefined, insulinLoggedBy: null, createdBy: null });
  });
  it('never carry insulin or an approval, whichever phone sends them', () => {
    const row = JSON.stringify(mealToRow('p', meal({ mealInsulin: 4, correctionInsulin: 1, insulinGivenAt: 'z', createdBy: 'someone', changes: [{ what: 'insulin', value: 9, at: 'z', changedAt: 'z', byAdult: true }], dose: { units: 4, carbs: 60, calculated: 4, approvedAt: 'z' }, photoUri: 'data:image/png;base64,AA' })));
    expect(row).not.toMatch(/nsulin|dose|base64|createdBy/);
    expect(row).toMatch(/"hasPhoto":true/);
  });
});

describe('saving a meal', () => {
  it('logs typed insulin only from someone who may approve, and only when it changed', () => {
    const fns = (approves: boolean, prev: Meal | undefined, next: Meal) => mealOps('p', approves, prev, next).map((o) => (o.t === 'rpc' ? o.fn : o.t === 'upsert' ? o.table : o.t));
    expect(fns(true, undefined, meal({ mealInsulin: 4 }))).toEqual(['meals', 'log_insulin']);
    expect(fns(true, meal({ mealInsulin: 4 }), meal({ mealInsulin: 4, note: 'y' }))).toEqual(['meals']);
    expect(fns(true, meal({ mealInsulin: 4 }), meal())).toEqual(['meals', 'log_insulin']);
    expect(fns(false, undefined, meal({ mealInsulin: 4 }))).toEqual(['meals']);
    expect(fns(false, undefined, meal({ photoUri: 'data:image/png;base64,AA' }))).toEqual(['meals', 'meal_photos']);
    expect(fns(false, undefined, meal({ photoUri: 'remote:m' }))).toEqual(['meals']);
  });
});

describe('merging', () => {
  const snap = { meals: [asRow(meal({ title: 'server' })), asRow(meal({ id: 'n', eatenAt: '2026-12-22T11:00:00.000Z' }))], approvals: [{ meal_id: 'n', units: 5, carbs: 60, calculated: null, approved_at: 'a' }], insulin: [] };
  it('takes the server version, with its approvals', () => {
    const r = mergeMeals([meal({ title: 'old' }), meal({ id: 'gone' })], snap, []);
    expect(r.map((m) => [m.id, m.title, m.dose?.units])).toEqual([['n', 'פסטה', 5], ['m', 'server', undefined]]);
  });
  it('brings back what was replaced, oldest first', () => {
    const row = (value: number, t: string) => ({ meal_id: 'm', what: 'before' as const, value, happened_at: '2026-12-22T10:00:00Z', changed_at: `2026-12-22T1${t}:00:00Z`, by_adult: false });
    const m = mergeMeals([], { ...snap, changes: [row(80, '2'), row(60, '1')] }, []).find((x) => x.id === 'm');
    expect(m?.changes?.map((x) => x.value)).toEqual([60, 80]);
  });
  it('keeps a change still waiting to be sent, including a delete', () => {
    expect(mergeMeals([meal({ title: 'mine' })], snap, [{ key: 'meal:m' }]).find((m) => m.id === 'm')?.title).toBe('mine');
    expect(mergeMeals([], snap, [{ key: 'meal:n' }]).map((m) => m.id)).toEqual(['m']);
  });
});

it('tells a lost connection from a refusal, so a refused change is not retried forever', () => {
  expect(errorCode({ error: null })).toBeNull();
  expect(errorCode({ error: { message: 'TypeError: Failed to fetch' }, status: 0 })).toBe('offline');
  expect(errorCode({ error: { message: 'x' }, status: 503 })).toBe('offline');
  expect(errorCode({ error: { message: 'JWT expired' }, status: 401 })).toBe('signed_out');
  expect(errorCode({ error: { message: 'meal_changed', code: 'P0001' }, status: 400 })).toBe('meal_changed');
  expect(errorCode({ error: { message: 'x', code: '42501' }, status: 403 })).toBe('not_allowed');
});
