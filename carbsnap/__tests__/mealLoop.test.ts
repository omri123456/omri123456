import { settle, withChanges } from '../src/domain/history';
import { currentLow, isHeavy, logAfter, logPast, mealInFocus, mealLoop, type LoopContext } from '../src/domain/mealLoop';
import type { Meal } from '../src/domain/types';

const now = new Date(2026, 11, 23, 15, 0);
const ago = (min: number) => new Date(now.getTime() - min * 60000).toISOString();
const ctx: LoopContext = { now, readings: [], followGlucose: true };
const meal = (min: number, p: Partial<Meal> = {}): Meal => ({
  id: `m${min}`, eatenAt: ago(min), items: [], totalCarbs: 60, carbsLow: 51, carbsHigh: 69,
  mealInsulin: null, correctionInsulin: null, bgBefore: null, bgAfter2h: null, bgAfterAt: null, tags: [], note: '', ...p,
});
const given = { mealInsulin: 5, insulinGivenAt: ago(30) };
const dose = (min: number) => ({ dose: { units: 5, carbs: 60, calculated: null, approvedAt: ago(min) } });
const insulin = (m: Meal, c = ctx) => mealLoop(m, c).insulin.state;

describe('insulin step', () => {
  it('waits for an adult, then asks once the hour for approving has passed', () => {
    expect(insulin(meal(5))).toBe('waiting');
    expect(insulin(meal(59))).toBe('waiting');
    expect(insulin(meal(60))).toBe('ask');
  });
  it('asks 15 minutes after an approval nobody marked', () => {
    expect(insulin(meal(20, dose(14)))).toBe('approved');
    expect(insulin(meal(20, dose(15)))).toBe('ask');
  });
  it('stops asking after 12 hours', () => {
    expect(insulin(meal(720))).toBe('ask');
    expect(insulin(meal(721))).toBe('unlogged');
  });
  it('is answered by any logged amount, zero included', () => {
    expect(mealLoop(meal(200, given), ctx).insulin).toEqual({ state: 'given', units: 5, at: given.insulinGivenAt });
    expect(insulin(meal(200, { mealInsulin: 0 }))).toBe('given');
  });
  it('expects nothing without carbs, or while a low is treated', () => {
    expect(insulin(meal(90, { totalCarbs: 0 }))).toBe('none');
    expect(insulin(meal(10, { bgBefore: 62 }))).toBe('none');
    expect(insulin(meal(10, { bgBefore: 62, ...dose(1) }))).toBe('none');
  });
});

describe('glucose after', () => {
  it('opens two hours after the meal, and is let go after four', () => {
    expect(mealLoop(meal(119, given), ctx)).toMatchObject({ closed: false, after: { state: 'early' } });
    expect(mealLoop(meal(120, given), ctx)).toMatchObject({ closed: false, after: { state: 'due' } });
    expect(mealLoop(meal(241, given), ctx)).toMatchObject({ closed: true, after: { state: 'missed' } });
  });
  it('takes the value from the sensor when nobody typed one', () => {
    const readings = [{ at: ago(82), mgdl: 145, source: 'cgm' as const }];
    expect(mealLoop(meal(200, given), { ...ctx, readings })).toMatchObject({ closed: true, after: { state: 'known', mgdl: 145 } });
    expect(mealLoop(meal(200, { ...given, bgAfter2h: 133 }), { ...ctx, readings }).after).toMatchObject({ mgdl: 133 });
  });
  it('is not required from a family that hides glucose', () => {
    expect(mealLoop(meal(10, given), { ...ctx, followGlucose: false })).toMatchObject({ closed: true, after: { state: 'off' } });
  });
  it('never closes a meal while insulin is unanswered', () => {
    expect(mealLoop(meal(200, { bgAfter2h: 130 }), ctx).closed).toBe(false);
  });
  it('suggests a later look only for heavy meals, until five hours', () => {
    expect(mealLoop(meal(30, given), ctx).late).toBeNull();
    const heavy = mealLoop(meal(30, { ...given, tags: ['high_fat'] }), ctx).late!;
    expect((heavy.from.getTime() - now.getTime()) / 60000).toBe(150);
    expect((heavy.until.getTime() - now.getTime()) / 60000).toBe(270);
    expect(mealLoop(meal(300, { ...given, tags: ['high_fat'] }), ctx).late).toBeNull();
    const cheese = (grams: number) => ({ id: 'c', foodId: 'c', nameHe: 'גבינה', carbsPer100g: 0, grams, gramsLow: grams, gramsHigh: grams, confidence: 1, highFatOrProtein: true, editedByUser: false, source: 'tzameret' as const });
    expect(isHeavy(meal(30, { items: [cheese(13)] }))).toBe(false);
    expect(isHeavy(meal(30, { items: [cheese(100)] }))).toBe(true);
  });
});

describe('a low right now', () => {
  const ago = (min: number) => new Date(now.getTime() - min * 60000).toISOString();
  const cgm = (min: number, mgdl: number) => ({ at: ago(min), mgdl, source: 'cgm' as const });
  it('counts a value typed after a meal like a sensor reading, for fifteen minutes', () => {
    const typed = (min: number) => meal(130, { bgAfter2h: 64, bgAfterAt: ago(min) });
    expect(currentLow([typed(2)], [], now)).toBe(64);
    expect(currentLow([typed(20)], [], now)).toBeNull();
    expect(currentLow([], [cgm(3, 62)], now)).toBe(62);
  });
  it('counts a value typed with a meal, so that another waiting meal cannot be approved', () => {
    expect(currentLow([meal(1, { bgBefore: 62 }), meal(20, { bgBefore: 130 })], [cgm(0, 142)], now)).toBe(62);
    expect(currentLow([meal(16, { bgBefore: 62 })], [], now)).toBeNull();
  });
  it('keeps a typed low while the sensor lags, until a newer typed value', () => {
    expect(currentLow([meal(130, { bgAfter2h: 64, bgAfterAt: ago(10) })], [cgm(1, 95)], now)).toBe(64);
    const low = meal(10, { bgBefore: 62 });
    const checked = meal(30, { bgBefore: 110, dose: { units: 2, calculated: null, carbs: 40, approvedAt: ago(1) } });
    expect(currentLow([low, checked], [], now)).toBeNull();
    expect(currentLow([low, checked], [cgm(0, 65)], now)).toBe(65);
  });
  it('sees a low from the sensor or typed, whichever is there', () => {
    expect(currentLow([meal(130, { bgAfter2h: 64, bgAfterAt: ago(1) })], [cgm(6, 95)], now)).toBe(64);
  });
});

describe('values that were replaced', () => {
  const low = meal(5, { bgBefore: 60 });
  const edit = (p: Partial<Meal>, byAdult: boolean, from: Meal = low, at = now) => withChanges(from, { ...from, ...p }, byAdult, at);
  it('stay on the meal, with who and when, and an unchanged meal gains nothing', () => {
    expect(edit({ bgBefore: 120 }, false).changes).toEqual([{ what: 'before', value: 60, at: low.eatenAt, changedAt: now.toISOString(), byAdult: false }]);
    expect(edit({ note: 'x' }, false)).toEqual({ ...low, note: 'x' });
    expect(withChanges(undefined, low, true, now)).toBe(low);
    const m = meal(130, { mealInsulin: 4, correctionInsulin: 1, insulinGivenAt: ago(120), bgAfter2h: 90, bgAfterAt: ago(5) });
    expect(edit({ mealInsulin: null, correctionInsulin: null, insulinGivenAt: null, bgAfter2h: null, bgAfterAt: null }, true, m).changes?.map((x) => [x.what, x.value, x.at])).toEqual([['insulin', 5, ago(120)], ['after', 90, ago(5)]]);
    // The editor builds a meal without them.
    expect(withChanges(edit({ bgBefore: 120 }, false), { ...low, bgBefore: 130 }, true, now).changes?.map((x) => x.value)).toEqual([60, 120]);
  });
  it('a low the child replaced or erased still stands, a mistake an adult fixed does not', () => {
    expect(currentLow([edit({ bgBefore: 120 }, false)], [], now)).toBe(60);
    expect(currentLow([edit({ bgBefore: null }, false)], [], now)).toBe(60);
    expect(currentLow([edit({ bgBefore: 160 }, true)], [], now)).toBeNull();
  });
  it('stands for fifteen minutes from the change, or until an adult measures again', () => {
    const changed = (min: number) => edit({ bgBefore: 120 }, false, low, new Date(ago(min)));
    expect(currentLow([changed(15)], [], now)).toBe(60);
    expect(currentLow([changed(16)], [], now)).toBeNull();
    expect(currentLow(settle([changed(4)]), [], now)).toBeNull();
    // Another low after that stands again.
    const [seen] = settle([changed(4)]);
    expect(currentLow([withChanges({ ...seen, bgBefore: 58 }, { ...seen, bgBefore: 130 }, false, now)], [], now)).toBe(58);
    expect(currentLow([edit({ bgBefore: 120 }, false, meal(90, { bgBefore: 60 }))], [], now)).toBeNull();
  });
});

describe('which meal the home screen shows', () => {
  const focus = (...ms: Meal[]) => mealInFocus(ms, ctx)?.meal.id;
  it('puts a waiting child first, then an open question, then a glucose check', () => {
    const check = meal(130, given), ask = meal(180), waiting = meal(10), closed = meal(1, { ...given, bgAfter2h: 120 });
    expect(focus(closed, check, ask, waiting)).toBe('m10');
    expect(focus(closed, check, ask)).toBe('m180');
    expect(focus(closed, check)).toBe('m130');
    expect(focus(closed)).toBe('m1');
  });
  it('leaves yesterday alone', () => expect(focus(meal(800))).toBeUndefined());
});

describe('writing it down later', () => {
  it('records insulin that was already given, once', () => {
    const at = new Date(ago(90));
    const done = logPast(meal(95), 4.5, at);
    expect(done).toMatchObject({ mealInsulin: 4.5, insulinGivenAt: at.toISOString() });
    expect(logPast(done, 9, now)).toBe(done);
    expect(logPast(meal(95), NaN, at).mealInsulin).toBeNull();
  });
  it('keeps the time glucose was really measured', () => {
    expect(logAfter(meal(150), 160, now)).toMatchObject({ bgAfter2h: 160, bgAfterAt: now.toISOString() });
  });
});
