import raw from '../src/data/tzameret.json';
import { buildDemoWeek } from '../src/demo/demoWeek';
import { clinicPhase, completeness, mealsInWindow } from '../src/domain/clinicWeek';
import { timeInRange } from '../src/domain/glucoseCurve';
import type { TzameretRow } from '../src/domain/foodSearch';
import { validateSettings } from '../src/domain/settingsValidation';

const now = new Date(2026, 11, 19, 14, 30);
const w = buildDemoWeek(raw as unknown as TzameretRow[], now);

describe('demo week', () => {
  it('uses real foods and only meals already eaten', () => {
    expect(w.meals.length).toBeGreaterThan(20);
    expect(w.meals.every((m) => new Date(m.eatenAt) < now)).toBe(true);
    expect(w.meals.every((m) => m.items.every((i) => i.foodId.startsWith('tz:') && i.source === 'tzameret'))).toBe(true);
  });
  it('has valid settings and a clinic week in progress with some gaps', () => {
    expect(validateSettings(w.settings)).toEqual({});
    expect(clinicPhase(w.clinicVisit.visitDate, now)).toBe('active');
    const c = completeness(mealsInWindow(w.meals, w.clinicVisit.visitDate), now);
    expect(c.ratio).toBeGreaterThan(0.6);
    expect(c.ratio).toBeLessThan(1);
  });
  it('simulates plausible glucose every 5 minutes up to now', () => {
    expect(w.readings.length).toBeGreaterThan(6 * 24 * 12);
    expect(new Date(w.readings[w.readings.length - 1].at) <= now).toBe(true);
    for (const r of w.readings) {
      expect(r.mgdl).toBeGreaterThanOrEqual(48);
      expect(r.mgdl).toBeLessThanOrEqual(320);
    }
    const tir = timeInRange(w.readings)!;
    expect(tir).toBeGreaterThan(0.5);
    expect(tir).toBeLessThan(0.95);
    expect(w.readings.some((r) => r.mgdl < 70)).toBe(true);
  });
  it('never records meal insulin at a low reading', () => {
    expect(w.meals.filter((m) => m.bgBefore != null && m.bgBefore < 70)).toEqual([]);
  });
  it('is deterministic', () => {
    expect(buildDemoWeek(raw as unknown as TzameretRow[], now).readings.slice(0, 50)).toEqual(w.readings.slice(0, 50));
  });
});

