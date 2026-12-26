import raw from '../src/data/tzameret.json';
import { fromTzameret, isHighFat, normalize, searchFoods, type TzameretRow } from '../src/domain/foodSearch';

const foods = (raw as unknown as TzameretRow[]).map(fromTzameret);

describe('tzameret data', () => {
  it('has thousands of foods with sane carb values', () => {
    expect(foods.length).toBeGreaterThan(4000);
    for (const f of foods) {
      expect(f.carbsPer100g).toBeGreaterThanOrEqual(0);
      expect(f.carbsPer100g).toBeLessThanOrEqual(100);
      for (const p of f.portions) expect(p.grams).toBeGreaterThan(0);
    }
  });
  it('carries portion weights for common foods', () => {
    const rice = foods.find((f) => f.nameHe === 'אורז לבן, מבושל, ללא תוספת שומן בבישול')!;
    expect(rice.carbsPer100g).toBe(27.8);
    expect(rice.portions).toContainEqual({ label: 'כוס', grams: 158 });
  });
});

describe('what is on a plate comes before what is in the cupboard', () => {
  it.each([
    ['חומוס', /^סלט חומוס/], ['שניצל', /^שניצל חזה עוף מטוגן/], ['פלאפל', /^כדורי פלאפל/], ['קוסקוס', /ביתי|מבושל ללא/], ['פתיתים', /^פתיתים מבושלים/], ['עדשים', /מבושלים|מונבטים|מרק/],
    ['טחינה', /^סלט טחינה/], ['מילקי', /מילקי/], ['פיתה', /^פיתה/], ['חומוס יבש', /^חומוס יבש/], ['קמח חומוס', /^קמח חומוס/], ['פתיתים יבשים', /יבשים/], ['טחינה גולמית', /^טחינה גולמית/], ['שניצל תירס', /^שניצל תירס/],
  ])('%s', (q, first) => expect(searchFoods(foods, q as string)[0].nameHe).toMatch(first as RegExp));
});

describe('searchFoods', () => {
  it('normalizes geresh and punctuation', () => {
    expect(normalize("ג'חנון, “ביתי”")).toBe('גחנון ביתי');
  });
  it('requires every word and ranks the generic item first', () => {
    const r = searchFoods(foods, 'אורז מבושל');
    expect(r.length).toBeGreaterThan(0);
    expect(r[0].nameHe.startsWith('אורז')).toBe(true);
    expect(r.every((f) => f.nameHe.includes('אורז') || f.nameEn.toLowerCase().includes('rice'))).toBe(true);
  });
  it('finds Israeli dishes', () => {
    expect(searchFoods(foods, 'שקשוקה')[0].nameHe).toMatch(/^שקשוקה/);
    expect(searchFoods(foods, 'בורקס').length).toBeGreaterThan(2);
    expect(searchFoods(foods, 'פיתה')[0].nameHe).toMatch(/^פיתה/);
  });
  it('matches English names too', () => {
    expect(searchFoods(foods, 'shakshuka').length).toBeGreaterThan(0);
  });
  it('returns nothing for an empty query or no match', () => {
    expect(searchFoods(foods, '  ')).toEqual([]);
    expect(searchFoods(foods, 'זזזזקקק')).toEqual([]);
  });
  it('flags high-fat foods', () => {
    expect(isHighFat({ fat: 25 })).toBe(true);
    expect(isHighFat({ fat: 2 })).toBe(false);
    expect(isHighFat({ fat: null })).toBe(false);
  });
});
