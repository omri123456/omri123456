import { formatGlucose, parseGlucose, toMgdl, fromMgdl } from '../src/domain/units';
import { glucoseBand, isLow } from '../src/domain/glucose';

describe('units', () => {
  it('round-trips mmol/L', () => {
    expect(fromMgdl(toMgdl(5.5, 'mmol/L'), 'mmol/L')).toBeCloseTo(5.5, 10);
  });
  it('formats per unit', () => {
    expect(formatGlucose(126.4, 'mg/dL')).toBe('126');
    expect(formatGlucose(180, 'mmol/L')).toBe('10.0');
  });
  it('parses input, accepting a decimal comma', () => {
    expect(parseGlucose('110', 'mg/dL')).toBe(110);
    expect(parseGlucose('6,1', 'mmol/L')).toBeCloseTo(109.9, 1);
    expect(parseGlucose('', 'mg/dL')).toBeNull();
    expect(parseGlucose('abc', 'mg/dL')).toBeNull();
    expect(parseGlucose('-4', 'mg/dL')).toBeNull();
  });
});

describe('glucose bands', () => {
  it.each([
    [50, 'very_low'],
    [54, 'low'],
    [69, 'low'],
    [70, 'in_range'],
    [180, 'in_range'],
    [181, 'high'],
  ])('%i mg/dL is %s', (v, band) => expect(glucoseBand(v)).toBe(band));
  it('isLow ignores missing values', () => {
    expect(isLow(null)).toBe(false);
    expect(isLow(65)).toBe(true);
  });
});
