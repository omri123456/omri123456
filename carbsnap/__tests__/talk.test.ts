jest.mock('../src/cloud/api', () => ({ authHeader: async () => ({}), fetchPhoto: async () => null }));
import raw from '../src/data/tzameret.json';
import { diaryAnswer } from '../src/domain/diaryAnswer';
import { fromTzameret, searchFoods, type TzameretRow } from '../src/domain/foodSearch';
import { blockerOf, changePlate, EMPTY_PLATE, mealFromDraft, setGrams, type PlateDraft } from '../src/domain/plateDraft';
import { cleanChanges, foodQuestion, safetyFirst, talkWith, type Change } from '../src/domain/talk';
import { diaryWeek } from '../src/domain/clinicWeek';
import { knownBg } from '../src/domain/dose';
import { candidatesFor, type Ask } from '../src/domain/recognition';
import type { Meal, MealItem } from '../src/domain/types';
import { changeText, lookupText } from '../src/features/talk/replies';

const foods = (raw as unknown as TzameretRow[]).map(fromTzameret);
const find = (q: string) => searchFoods(foods, q, 10);
const item = (id: string, nameHe: string, carbsPer100g: number, grams: number, confidence = 0.8): MealItem => ({
  id, foodId: id, nameHe, carbsPer100g, grams, gramsLow: Math.round(grams * 0.8), gramsHigh: Math.round(grams * 1.2), confidence, highFatOrProtein: false, editedByUser: false, source: 'tzameret',
});
const plate: PlateDraft = { title: 'שניצל עם אורז', items: [item('a', 'שניצל עוף, מטוגן', 15, 120), item('b', 'אורז לבן, מבושל', 28, 160)], unmatched: [{ id: 'u', name: 'גלידת קוסמוס', grams: 80 }] };
const plain = (s: string) => s.replace(/[\u2066\u2069]/g, '');

describe('a low or a dose question never waits for the model', () => {
  it.each([['סוכר 62', 62], ['הסוכר שלי 55 עכשיו', 55], ['יש לי סוכר של 3.2', null], ['סוכר: 48', 48], ['סוכר ירד ל-60', 60], ['סוכר 3.2', 57.65]])('%s', (t, mgdl) => {
    const s = safetyFirst(t);
    if (mgdl == null) return;
    expect(s?.kind).toBe('low');
    expect((s as { mgdl: number }).mgdl).toBeCloseTo(mgdl as number, 1);
  });
  it.each(['אני בהיפו', 'הסוכר נמוך', 'היפוגליקמיה', 'סוכר מאוד נמוך'])('low without a number: %s', (t) => expect(safetyFirst(t)).toEqual({ kind: 'low', mgdl: null }));
  it.each(['כמה אינסולין להזריק?', 'כמה יחידות לתת לו', 'איזה בולוס צריך', 'להזריק עכשיו?'])('dose: %s', (t) => expect(safetyFirst(t)).toEqual({ kind: 'insulin' }));
  it.each(['סוכר 5 גרם', 'קפה עם סוכר 2 כפיות', 'קולה בלי סוכר 330 מ"ל', 'קולה ללא סוכר 50', 'סוכר 140', 'סוכר 7.5', 'השניצל 60 גרם', 'שתי יחידות נקניק', 'הסוכר לא נמוך', 'עוגה עם אבקת סוכר', 'היפופוטם משוקולד'])('just food: %s', (t) => expect(safetyFirst(t)).toBeNull());
  it('a question about dosing is never shown', () => {
    expect(foodQuestion('כמה אינסולין הזרקת?')).toBe('');
    expect(foodQuestion('השתייה רגילה או דיאט?')).toBe('השתייה רגילה או דיאט?');
  });
});

describe('commands', () => {
  const base = { intent: 'edit', changes: [], add: [], diary: 'today', title_he: '', question_he: '' };
  const say = (...replies: unknown[]): Ask => async () => replies.shift();
  const input = { text: 'x', plate: [{ name: 'שניצל', grams: 120 }] };
  it('drops changes that point nowhere or make no sense', () => {
    const set = (i: unknown, grams: unknown) => ({ item: i, action: 'set_grams', grams, weighed: 'yes' });
    expect(cleanChanges([set(0, 150), set(5, 150), set(-1, 1), set(1, 0), set(1, 9000), set(1, NaN), null, { item: 1, action: 'eat' }], 2)).toEqual([{ item: 0, grams: 150, weighed: false }]);
    expect(cleanChanges('x', 2)).toEqual([]);
  });
  it('an edit that changes nothing is not an edit', async () => expect((await talkWith(say(base), find, input)).intent).toBe('other'));
  it('an unknown command is an error', async () => {
    for (const bad of [null, {}, { ...base, intent: 'dose' }]) await expect(talkWith(say(bad), find, input)).rejects.toThrow('no_answer');
  });
  it('foods come from the database, and a dose question carries nothing else', async () => {
    const pita = { name_he: 'פיתה', name_en: 'pita', search_he: ['פיתה'], grams: 100, grams_low: 90, grams_high: 110, confidence: 0.9, carbs: 999 };
    const id = find('פיתה')[0].id;
    const r = await talkWith(say({ ...base, add: [pita] }, { picks: [{ item: 0, food_id: id }] }), find, input);
    expect(r.items).toEqual([{ name: 'פיתה', grams: 100, gramsLow: 80, gramsHigh: 120, confidence: 0.9, foodId: id }]);
    const i = await talkWith(say({ ...base, intent: 'insulin', changes: [{ item: 0, action: 'remove', grams: 0, weighed: false }], add: [pita], question_he: 'ש' }), find, input);
    expect(i).toMatchObject({ intent: 'insulin', changes: [], items: [], question: '' });
  });
});

describe('the plate', () => {
  it('changes the right foods, unmatched ones included', () => {
    const changes: Change[] = [{ item: 0, grams: 150, weighed: true }, { item: 1, remove: true }, { item: 2, grams: 40, weighed: false }];
    const d = changePlate(plate, changes, { items: [item('c', 'פיתה, לבנה', 55, 100)] });
    expect(d.items.map((i) => [i.id, i.grams, i.gramsLow, i.gramsHigh])).toEqual([['a', 150, 150, 150], ['c', 100, 80, 120]]);
    expect(d.unmatched).toEqual([{ id: 'u', name: 'גלידת קוסמוס', grams: 40 }]);
    expect(d.title).toBe('שניצל עם אורז');
    expect(plate.items[0].grams).toBe(120);
  });
  it('keeps a range around a weight nobody weighed', () => expect(setGrams(plate.items[0], 200, false)).toMatchObject({ gramsLow: 170, gramsHigh: 230 }));
  it('will not save what still needs a person', () => {
    const ok = { ...plate, unmatched: [] };
    const at = { now: new Date('2026-12-23T12:00:00Z'), bgBefore: 62 };
    expect(blockerOf(plate, false)).toBe('unmatched');
    expect(blockerOf(EMPTY_PLATE, false)).toBe('empty');
    expect(blockerOf({ ...ok, items: [item('z', 'אורז', 28, 100, 0.4)] }, false)).toBe('unsure');
    expect(blockerOf({ ...ok, items: [item('z', 'אורז', 28, 340)] }, true)).toBe('high');
    expect(blockerOf({ ...ok, items: [item('z', 'אורז', 28, 340)] }, false)).toBeNull();
    expect(() => mealFromDraft(plate, false, at)).toThrow();
    expect(mealFromDraft(ok, false, at)).toMatchObject({ totalCarbs: 62.8, carbsLow: 50.2, carbsHigh: 75.4, bgBefore: 62, dose: null, mealInsulin: null });
  });
});

describe('replies', () => {
  it('say what changed and the new total', () => {
    const changes: Change[] = [{ item: 0, grams: 150, weighed: false }, { item: 2, remove: true }];
    expect(changeText(plate, changePlate(plate, changes, {}), changes, { items: [], unmatched: [] })).toBe('עדכנתי: שניצל עוף, 150 גרם. הורדתי: גלידת קוסמוס. עכשיו 67 גרם פחמימות.');
    const gone: Change[] = [{ item: 0, remove: true }];
    const one = { ...plate, items: [plate.items[0]], unmatched: [] };
    expect(changeText(one, changePlate(one, gone, {}), gone, { items: [], unmatched: [] })).toBe('הורדתי: שניצל עוף. הצלחת ריקה.');
  });
  it('look a food up without inventing', () => {
    expect(plain(lookupText({ items: [item('c', 'פיתה, לבנה', 55, 100)], unmatched: [{ id: 'q', name: 'קוסמוס', grams: 5 }] }))).toBe('פיתה, 100 גרם: 55 גרם פחמימות, טווח 44–66.\nלא מצאתי במאגר: קוסמוס.');
  });
  it('answer from the diary', () => {
    const now = new Date(2026, 11, 23, 20, 0);
    const meal = (d: Date, carbs: number): Meal => ({ ...mealFromDraft({ ...plate, unmatched: [] }, false, { now: d, bgBefore: null }), totalCarbs: carbs, carbsLow: carbs - 10, carbsHigh: carbs + 10 });
    const meals = [meal(new Date(2026, 11, 23, 8, 5), 40), meal(new Date(2026, 11, 23, 13, 0), 60), meal(new Date(2026, 11, 20, 13, 0), 80), meal(new Date(2026, 11, 10, 13, 0), 500), meal(new Date(2026, 11, 23, 22, 0), 500)];
    const ask = (s: 'today' | 'week' | 'last', ms = meals) => plain(diaryAnswer(s, ms, now, () => 'ארוחה'));
    expect(ask('today')).toBe('היום נרשמו 2 ארוחות, 100 גרם פחמימות (80–120).');
    expect(ask('week')).toBe('בשבוע האחרון נרשמו 3 ארוחות ב-2 ימים. בממוצע 90 גרם פחמימות ביום שנרשם.');
    expect(ask('last')).toBe('הארוחה האחרונה: ארוחה, היום ב-13:00. 60 גרם פחמימות (50–70).');
    expect([ask('today', []), ask('week', []), ask('last', [])]).toEqual(['עוד לא נרשמה ארוחה היום.', 'אין ארוחות ביומן מהשבוע האחרון.', 'עוד אין ארוחות ביומן.']);
  });
});

describe('glucose to act on', () => {
  const now = new Date('2026-12-23T12:10:00Z');
  const m = (bgBefore: number | null, min: number) => ({ bgBefore, eatenAt: new Date(now.getTime() - min * 60000).toISOString() });
  it('a typed low is not hidden by a higher sensor value until time has passed', () => {
    expect(knownBg(m(62, 1), 140, now)).toBe(62);
    expect(knownBg(m(62, 15), 140, now)).toBe(62);
    expect(knownBg(m(62, 16), 140, now)).toBe(140);
    expect(knownBg(m(62, 60), null, now)).toBe(62);
  });
  it('a sensor low always wins over a typed normal value', () => {
    expect(knownBg(m(120, 1), 60, now)).toBe(60);
    expect(knownBg(m(65, 1), 50, now)).toBe(50);
    expect(knownBg(m(null, 1), 110, now)).toBe(110);
    expect(knownBg(m(120, 1), null, now)).toBe(120);
  });
});

describe('the week in the diary', () => {
  it('runs Sunday to Saturday and adds each day up', () => {
    const at = (d: Date, carbs: number): Meal => ({ ...mealFromDraft({ ...plate, unmatched: [] }, false, { now: d, bgBefore: null }), totalCarbs: carbs, carbsLow: carbs - 5, carbsHigh: carbs + 5 });
    const w = diaryWeek([at(new Date(2026, 11, 23, 8), 40), at(new Date(2026, 11, 23, 13), 60), at(new Date(2026, 11, 20, 0, 1), 10), at(new Date(2026, 11, 19, 23, 59), 99)], new Date(2026, 11, 23, 23));
    expect(w.map((d) => [d.ymd.slice(8), d.carbs])).toEqual([['20', 10], ['21', 0], ['22', 0], ['23', 100], ['24', 0], ['25', 0], ['26', 0]]);
    expect([w[3].low, w[3].high, w[3].meals.map((m) => m.totalCarbs)]).toEqual([90, 110, [60, 40]]);
  });
});

describe('everyday words find the right food', () => {
  const near = (q: string, re: RegExp, top = 10) => expect(find(q).slice(0, top).map((f) => f.nameHe).join(' | ')).toMatch(re);
  it.each<[string, RegExp]>([
    ["צ'יפס", /תפוחי אדמה, מטוגנים/], ['צ׳יפס מטוגן', /תפוחי אדמה, מטוגנים/], ['פסטה מבושלת', /פסטה, חיטה, מבושלות/], ['ספגטי', /פסטה, חיטה, מבושלות/], ['ספגטי מבושל', /פסטה, חיטה, מבושלות/],
    ['לחמנייה', /לחמניה/], ['סופגנייה', /סופגניה/], ['נקניקיה', /נקניקיות/], ['פיתה לבנה', /פיתה ביתית מקמח לבן/], ['קולה', /קולה, כולל פפסי/], ['קולה זירו', /קולה, ללא סוכר, דיאט/], ['אורז לבן מבושל', /אורז לבן, מבושל/],
  ])('%s', (q, re) => near(q, re));
  it('a cookie with chocolate chips stays a cookie', () => near("עוגיות שוקולד צ'יפס", /^עוגיות שוקולד צ'יפס/, 1));
  it('a zero cola never offers the regular one', () => expect(find('קולה זירו').every((f) => f.carbsPer100g < 2)).toBe(true));
  it('a long query falls back to its first words, and one query never crowds out another', () => {
    const seen = { name: 'פסטה ברוטב שמנת ופטריות של סבתא', nameEn: '', search: ['אורז'], grams: 1, gramsLow: 1, gramsHigh: 1, confidence: 1 };
    const names = candidatesFor(seen, find).map((f) => f.nameHe);
    expect(names.some((n) => n.includes('פסטה'))).toBe(true);
    expect(names.some((n) => n.includes('אורז'))).toBe(true);
  });
});
