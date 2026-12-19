import fs from 'fs';
import path from 'path';
import { calculateBolus, type BolusInput } from '../src/domain/bolus/bolusCalculator';
import { BOLUS_CALCULATOR_ENABLED } from '../src/domain/bolus/featureFlags';

const input: BolusInput = { carbs: 60, icr: 10, bg: 160, targetBg: 110, isf: 50, iob: 0.5, maxBolus: 15 };

describe('calculateBolus', () => {
  it('applies carbs/ICR + (BG − target)/ISF − IOB', () => {
    expect(calculateBolus(input)).toEqual({ status: 'ok', units: 6.5, carbPart: 6, correctionPart: 1 });
  });
  it('reduces the dose when BG is below target but not low', () => {
    expect(calculateBolus({ ...input, bg: 85, iob: 0 })).toMatchObject({ status: 'ok', units: 5.5 });
  });
  it('never goes below zero', () => {
    expect(calculateBolus({ ...input, carbs: 0, bg: 90, iob: 2 })).toMatchObject({ status: 'ok', units: 0 });
  });
  it('blocks any insulin when BG is low', () => {
    expect(calculateBolus({ ...input, bg: 65 })).toEqual({ status: 'blocked_low_bg', units: 0 });
  });
  it('caps at the maximum bolus', () => {
    expect(calculateBolus({ ...input, carbs: 300 })).toEqual({ status: 'exceeds_max', units: 15, uncapped: 30.5 });
  });
  it('uses no correction without a BG reading', () => {
    expect(calculateBolus({ ...input, bg: null, iob: 0 })).toMatchObject({ status: 'ok', units: 6 });
  });
  it.each([
    [{ icr: 0 }], [{ isf: 0 }], [{ maxBolus: 0 }], [{ carbs: -1 }], [{ iob: NaN }], [{ bg: 0 }], [{ targetBg: 0 }],
  ])('rejects invalid input %o', (bad) => {
    expect(calculateBolus({ ...input, ...bad }).status).toBe('invalid_input');
  });
});

describe('bolus feature flag', () => {
  it('is off', () => expect(BOLUS_CALCULATOR_ENABLED).toBe(false));
  it('is not imported by any screen or component', () => {
    const roots = ['src/app', 'src/features', 'src/ui', 'src/store'].map((d) => path.join(__dirname, '..', d));
    const offenders: string[] = [];
    const walk = (dir: string) => {
      if (!fs.existsSync(dir)) return;
      for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, f.name);
        if (f.isDirectory()) walk(p);
        else if (/\.(t|j)sx?$/.test(f.name) && /bolus/i.test(fs.readFileSync(p, 'utf8'))) offenders.push(p);
      }
    };
    roots.forEach(walk);
    expect(offenders).toEqual([]);
  });
});
