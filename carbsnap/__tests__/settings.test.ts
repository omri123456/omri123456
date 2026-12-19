import { icrAt, validateIcrSchedule, validateSettings } from '../src/domain/settingsValidation';
import type { PatientSettings } from '../src/domain/types';

const base: PatientSettings = {
  deliveryMethod: 'pump', pumpModel: '', cgmModel: '', insulinType: '',
  icrSchedule: [{ start: '06:00', icr: 10 }, { start: '12:00', icr: 12 }, { start: '18:00', icr: 15 }],
  isf: 50, targetBg: 110, insulinDurationHours: 4, glucoseUnit: 'mg/dL',
};

describe('validateSettings', () => {
  it('accepts plausible settings', () => expect(validateSettings(base)).toEqual({}));
  it('catches typos outside plausible ranges', () => {
    const e = validateSettings({ ...base, isf: 5, targetBg: 300, insulinDurationHours: 12 });
    expect(Object.keys(e).sort()).toEqual(['insulinDurationHours', 'isf', 'targetBg']);
  });
  it('rejects bad schedules', () => {
    expect(validateIcrSchedule([])).not.toBeNull();
    expect(validateIcrSchedule([{ start: '25:00', icr: 10 }])).not.toBeNull();
    expect(validateIcrSchedule([{ start: '06:00', icr: 10 }, { start: '06:00', icr: 12 }])).not.toBeNull();
    expect(validateIcrSchedule([{ start: '06:00', icr: 0.5 }])).not.toBeNull();
  });
});

describe('icrAt', () => {
  const at = (h: number, m = 0) => new Date(2026, 11, 19, h, m);
  it('picks the entry in effect', () => {
    expect(icrAt(base.icrSchedule, at(6))).toBe(10);
    expect(icrAt(base.icrSchedule, at(11, 59))).toBe(10);
    expect(icrAt(base.icrSchedule, at(12))).toBe(12);
    expect(icrAt(base.icrSchedule, at(23))).toBe(15);
  });
  it('wraps past midnight to the last entry', () => expect(icrAt(base.icrSchedule, at(2))).toBe(15));
  it('works with an unsorted schedule', () =>
    expect(icrAt([{ start: '18:00', icr: 15 }, { start: '06:00', icr: 10 }], at(7))).toBe(10));
});
