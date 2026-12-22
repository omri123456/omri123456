import fs from 'fs';
import path from 'path';
import { activeInsulin, approveDose, calculateDose, checkTypedDose, doseStatus, floorToStep, markGiven, openMeal, type DoseContext } from '../src/domain/dose';
import type { Meal, PatientSettings } from '../src/domain/types';

jest.mock('../src/domain/bolus/featureFlags', () => ({ DOSE_CALCULATION_FOR_ADULTS: true }));

it('is off unless a build turns it on', () => {
  expect(jest.requireActual('../src/domain/bolus/featureFlags').DOSE_CALCULATION_FOR_ADULTS).toBe(false);
});

const now = new Date(2026, 11, 22, 12, 0);
const ago = (min: number) => new Date(now.getTime() - min * 60000).toISOString();
const settings: PatientSettings = {
  deliveryMethod: 'pens', pumpModel: '', cgmModel: '', insulinType: '',
  icrSchedule: [{ start: '06:00', icr: 10 }, { start: '17:00', icr: 20 }],
  isf: 50, targetBg: 110, insulinDurationHours: 4, glucoseUnit: 'mg/dL', doseStep: 0.5, maxDose: 10,
};
const meal = (p: Partial<Meal> = {}): Meal => ({
  id: 'm', eatenAt: ago(5), items: [{ id: 'i', foodId: 'f', nameHe: 'x', carbsPer100g: 60, grams: 100, gramsLow: 85, gramsHigh: 115, confidence: 0.8, highFatOrProtein: false, editedByUser: false }],
  totalCarbs: 60, carbsLow: 51, carbsHigh: 69, mealInsulin: null, correctionInsulin: null, bgBefore: null, bgAfter2h: null, bgAfterAt: null, tags: [], note: '', ...p,
});
const run = (p: Partial<DoseContext> = {}) => calculateDose({ meal: meal(), meals: [], settings, bg: 110, confirmedNotLow: false, now, ...p });

describe('calculateDose', () => {
  it('uses the parent’s ratio and gives a range from the carb range', () => {
    expect(run()).toMatchObject({ status: 'ok', units: 6, low: 5, high: 6.5, icr: 10, correctionPart: 0, activeInsulin: 0 });
  });
  it('uses the ratio for the time of the meal', () => {
    const evening = new Date(2026, 11, 22, 18, 0);
    expect(run({ now: evening, meal: meal({ eatenAt: evening.toISOString() }) })).toMatchObject({ icr: 20, units: 3 });
  });
  it('still covers the food when an earlier meal’s insulin is active', () => {
    const earlier = meal({ id: 'old', eatenAt: ago(10), insulinGivenAt: ago(10), mealInsulin: 5 });
    expect(run({ meals: [earlier] })).toMatchObject({ units: 6, activeInsulin: 0 });
    expect(run({ bg: 160, meals: [earlier] })).toMatchObject({ units: 6, correctionPart: 1, activeInsulin: 1 });
  });
  it('takes less for food when glucose is under target', () => {
    expect(run({ bg: 85 })).toMatchObject({ units: 5.5, correctionPart: -0.5 });
  });
  it('adds a correction and takes active insulin off it', () => {
    const earlier = meal({ id: 'old', eatenAt: ago(120), insulinGivenAt: ago(120), mealInsulin: 4 });
    expect(run({ bg: 210, meals: [earlier] })).toMatchObject({ units: 6, correctionPart: 2, activeInsulin: 2 });
  });
  it('rounds down, never up', () => {
    expect(floorToStep(6.99, 0.5)).toBe(6.5);
    expect(floorToStep(0.3, 0.1)).toBe(0.3);
    expect(run({ meal: meal({ totalCarbs: 69 }) })).toMatchObject({ units: 6.5 });
  });
  it.each([
    ['low', { bg: 65 }],
    ['low', { bg: 69, confirmedNotLow: true }],
    ['bad_bg', { bg: 900 }],
    ['need_bg', { bg: null }],
    ['need_max', { settings: { ...settings, maxDose: undefined } }],
    ['over_max', { meal: meal({ totalCarbs: 140, carbsHigh: 160 }) }],
    ['too_old', { meal: meal({ eatenAt: ago(61) }) }],
    ['no_carbs', { meal: meal({ totalCarbs: 0 }) }],
    ['review_items', { meal: meal({ items: [{ ...meal().items[0], confidence: 0.4 }] }) }],
  ] as [string, Partial<DoseContext>][])('shows no number: %s', (reason, p) => {
    expect(run(p)).toEqual({ status: 'blocked', reason });
  });
  it('covers food only when glucose is unknown but confirmed not low', () => {
    expect(run({ bg: null, confirmedNotLow: true })).toMatchObject({ status: 'ok', units: 6, correctionPart: null });
  });
  it('covers food only for pumps, whose active insulin the app cannot see', () => {
    expect(run({ bg: 210, settings: { ...settings, deliveryMethod: 'pump' } })).toMatchObject({ units: 6, foodOnly: true, correctionPart: null, activeInsulin: null });
  });
});

describe('approval', () => {
  it('waits for an adult, then for the injection, and logs it once', () => {
    const m = meal({ bgBefore: 120 });
    expect(doseStatus(m, now)).toBe('waiting');
    expect(markGiven(m, now)).toBe(m);
    const a = approveDose(m, 5.5, 6, now);
    expect(doseStatus(a, now)).toBe('approved');
    const g = markGiven(a, now);
    expect(g).toMatchObject({ mealInsulin: 5.5, insulinGivenAt: now.toISOString() });
    expect(doseStatus(g, now)).toBe('given');
    expect(markGiven(g, new Date(now.getTime() + 60000))).toBe(g);
  });
  it('lapses when the carbs change or after an hour', () => {
    const a = approveDose(meal(), 6, 6, now);
    expect(doseStatus({ ...a, totalCarbs: 40 }, now)).toBe('waiting');
    expect(doseStatus(a, new Date(now.getTime() + 61 * 60000))).toBe('waiting');
  });
  it('is not given when glucose is low', () => {
    const a = approveDose(meal({ bgBefore: 120 }), 6, 6, now);
    expect(markGiven(a, now, 62)).toBe(a);
    const b = { ...a, bgBefore: 60 };
    expect(markGiven(b, now)).toBe(b);
  });
  it('checks typed doses', () => {
    expect(checkTypedDose('4,5', settings)).toEqual({ units: 4.5, needsConfirm: false });
    expect(checkTypedDose('55', settings)).toHaveProperty('error');
    expect(checkTypedDose('4.3', settings)).toHaveProperty('error');
    expect(checkTypedDose('', settings)).toHaveProperty('error');
    expect(checkTypedDose('-1', settings)).toHaveProperty('error');
    expect(checkTypedDose('12', { ...settings, maxDose: 20 })).toEqual({ units: 12, needsConfirm: true });
  });
});

it('active insulin falls to zero over the action time', () => {
  const m = meal({ mealInsulin: 4, correctionInsulin: 1, insulinGivenAt: ago(60) });
  expect(activeInsulin([m], 4, now)).toBe(3.75);
  expect(activeInsulin([m], 4, now, 'm')).toBe(0);
  expect(activeInsulin([{ ...m, insulinGivenAt: ago(300) }], 4, now)).toBe(0);
});

it('finds the meal in progress', () => {
  const done = meal({ id: 'a', mealInsulin: 3 });
  const old = meal({ id: 'b', eatenAt: ago(400) });
  expect(openMeal([done, old], now)).toBeNull();
  expect(openMeal([done, old, meal({ id: 'c' })], now)?.id).toBe('c');
});

it('child screens never touch the calculation', () => {
  for (const f of ['src/features/dose/ChildDose.tsx', 'src/features/home/ChildHome.tsx']) {
    const src = fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
    expect(src).not.toMatch(/calculateDose|calculateBolus|calculated|AdultDose/);
  }
});
