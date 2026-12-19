import { mealSlot, observations, slotStats } from '../src/domain/patterns';
import type { Meal } from '../src/domain/types';

const meal = (h: number, before: number | null, after: number | null, extra: Partial<Meal> = {}): Meal => ({
  id: `${h}-${before}-${after}`, eatenAt: new Date(2026, 11, 15, h).toISOString(), items: [], totalCarbs: 40, carbsLow: 40, carbsHigh: 40,
  mealInsulin: 4, correctionInsulin: null, bgBefore: before, bgAfter2h: after, bgAfterAt: null, tags: [], note: '', ...extra,
});

describe('patterns', () => {
  it('assigns meal slots by hour', () => {
    expect(mealSlot(new Date(2026, 0, 1, 7).toISOString())).toBe('breakfast');
    expect(mealSlot(new Date(2026, 0, 1, 13).toISOString())).toBe('lunch');
    expect(mealSlot(new Date(2026, 0, 1, 19).toISOString())).toBe('dinner');
    expect(mealSlot(new Date(2026, 0, 1, 16).toISOString())).toBe('other');
  });
  it('needs enough meals with both readings', () => {
    expect(slotStats([meal(7, 100, 200), meal(7, 100, 190), meal(7, null, 180)])).toEqual([]);
  });
  it('phrases a difference as an observation and a question, never a dose change', () => {
    const meals = [meal(7, 100, 190), meal(8, 110, 200), meal(7, 120, 200), meal(19, 100, 120), meal(19, 120, 140), meal(20, 110, 125)];
    const obs = observations(meals, (v) => `${v}`);
    expect(obs).toHaveLength(1);
    expect(obs[0].text).toContain('ארוחות בוקר');
    expect(obs[0].question).toMatch(/^שאלה לביקורת/);
    expect(obs[0].text + obs[0].question).not.toMatch(/יחידות|להזריק|להוריד|להעלות את המינון/);
  });
});

it('phrases a drop as a drop, not a negative number', () => {
  const meals = [meal(7, 100, 190), meal(8, 110, 200), meal(7, 120, 200), meal(19, 140, 120), meal(19, 150, 130), meal(20, 150, 135)];
  const [o] = observations(meals, (v) => `${v}`);
  expect(o.text).toContain('ירד בכ-20');
  expect(o.text).not.toMatch(/(^|[\s(])-\d|\d-/);
});
