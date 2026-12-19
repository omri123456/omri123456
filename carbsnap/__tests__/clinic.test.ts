import { clinicDay, clinicPhase, clinicWindow, completeness, mealsInWindow, missingFields, toYmd } from '../src/domain/clinicWeek';
import { diaryRows, toCsv, toPrintableHtml } from '../src/domain/clinicExport';
import type { Meal } from '../src/domain/types';

const meal = (o: Partial<Meal>): Meal => ({
  id: 'm', eatenAt: new Date(2026, 11, 15, 8, 5).toISOString(), items: [
    { id: 'i', foodId: 'f', nameHe: 'לחם', carbsPer100g: 50, grams: 60, gramsLow: 50, gramsHigh: 70, confidence: 1, highFatOrProtein: false, editedByUser: true },
  ],
  totalCarbs: 30, carbsLow: 25, carbsHigh: 35, mealInsulin: 3, correctionInsulin: null,
  bgBefore: 120, bgAfter2h: 160, bgAfterAt: null, tags: [], note: '', ...o,
});

describe('clinic week', () => {
  const visit = '2026-12-22';
  it('opens 7 days before the visit', () => {
    const w = clinicWindow(visit);
    expect(toYmd(w.start)).toBe('2026-12-15');
    expect(toYmd(w.end)).toBe('2026-12-22');
  });
  it('knows the phase and day', () => {
    expect(clinicPhase(visit, new Date(2026, 11, 14, 23))).toBe('before');
    expect(clinicPhase(visit, new Date(2026, 11, 15, 0))).toBe('active');
    expect(clinicDay(visit, new Date(2026, 11, 15, 9))).toBe(1);
    expect(clinicDay(visit, new Date(2026, 11, 21, 22))).toBe(7);
    expect(clinicPhase(visit, new Date(2026, 11, 22, 0))).toBe('after');
    expect(clinicDay(visit, new Date(2026, 11, 22, 9))).toBeNull();
  });
  it('selects meals in the window, oldest first', () => {
    const inside2 = meal({ id: 'b', eatenAt: new Date(2026, 11, 20, 13).toISOString() });
    const inside1 = meal({ id: 'a' });
    const outside = meal({ id: 'c', eatenAt: new Date(2026, 11, 22, 8).toISOString() });
    expect(mealsInWindow([inside2, outside, inside1], visit).map((m) => m.id)).toEqual(['a', 'b']);
  });
});

describe('completeness', () => {
  const eaten = new Date(2026, 11, 15, 12, 0);
  it('only counts the post-meal reading as missing after two hours', () => {
    const m = meal({ eatenAt: eaten.toISOString(), bgAfter2h: null });
    expect(missingFields(m, new Date(2026, 11, 15, 13, 59))).toEqual([]);
    expect(missingFields(m, new Date(2026, 11, 15, 14, 0))).toEqual(['bgAfter2h']);
  });
  it('treats correction insulin as optional', () => {
    expect(missingFields(meal({ correctionInsulin: null }), new Date(2026, 11, 20))).toEqual([]);
  });
  it('reports the ratio', () => {
    const c = completeness([meal({ id: 'a' }), meal({ id: 'b', bgBefore: null, mealInsulin: null })], new Date(2026, 11, 20));
    expect(c.complete).toBe(1);
    expect(c.ratio).toBe(0.5);
    expect(c.incomplete[0].missing).toEqual(['bgBefore', 'mealInsulin']);
    expect(completeness([], new Date()).ratio).toBe(1);
  });
});

describe('export', () => {
  it('builds diary rows in the clinic layout', () => {
    const [r] = diaryRows([meal({ tags: ['exercise'], note: 'אחרי כדורגל', correctionInsulin: 0.5 })], 'mg/dL');
    expect(r).toEqual({
      date: '15/12/2026', time: '08:05', food: 'לחם 60 ג׳', carbs: '30 (25–35)', mealInsulin: '3', correction: '0.5',
      bgBefore: '120', bgAfter: '160', notes: 'פעילות גופנית; אחרי כדורגל',
    });
  });
  it('converts glucose to mmol/L when chosen', () => {
    const [r] = diaryRows([meal({})], 'mmol/L');
    expect(r.bgBefore).toBe('6.7');
  });
  it('writes CSV with a BOM, quoting and formula neutralising', () => {
    const csv = toCsv([meal({ note: '=HYPERLINK("x") "quoted"' })], 'mg/dL');
    expect(csv.startsWith('\uFEFF"תאריך"')).toBe(true);
    expect(csv).toContain(`"'=HYPERLINK(""x"") ""quoted"""`);
    expect(csv.trim().split('\r\n')).toHaveLength(2);
  });
  it('escapes HTML in the printable report', () => {
    const html = toPrintableHtml([meal({ note: '<script>x</script>' })], 'mg/dL', {
      patientName: 'נועה', visitDate: '22/12/2026', periodLabel: '15–21/12', settingsSummary: '',
    });
    expect(html).toContain('dir="rtl"');
    expect(html).not.toContain('<script>x');
    expect(html).toContain('&lt;script&gt;');
  });
});
