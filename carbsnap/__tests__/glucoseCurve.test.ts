import { formatDuration, readingNear, responseStats, timeInRange, windowAround } from '../src/domain/glucoseCurve';
import type { GlucoseReading } from '../src/domain/types';

const at = new Date(2026, 11, 15, 8, 0);
const series = (vals: number[], startMin = -10, step = 5): GlucoseReading[] =>
  vals.map((mgdl, i) => ({ at: new Date(at.getTime() + (startMin + i * step) * 60000).toISOString(), mgdl, source: 'cgm' }));

describe('windowAround', () => {
  it('keeps readings 15 min before to 3 h after, as minutes', () => {
    const r = series([100, 101, 102], -20, 10); // -20, -10, 0
    expect(windowAround(r, at.toISOString()).map((p) => p.minutes)).toEqual([-10, 0]);
  });
});

describe('responseStats', () => {
  it('finds the peak, rise and return to range', () => {
    // -10 … +170 every 20 min
    const r = series([110, 112, 150, 195, 205, 190, 175, 160, 140, 125], -10, 20);
    const s = responseStats(windowAround(r, at.toISOString()))!;
    expect(s.start).toBe(110);
    expect(s.peak).toBe(205);
    expect(s.peakMinutes).toBe(70);
    expect(s.rise).toBe(95);
    expect(s.backInRangeMinutes).toBe(110);
    expect(s.wentLow).toBe(false);
    expect(s.partial).toBe(false);
  });
  it('notes a low and a window cut short', () => {
    const r = series([120, 110, 90, 68], -5, 15);
    const s = responseStats(windowAround(r, at.toISOString()))!;
    expect(s.wentLow).toBe(true);
    expect(s.partial).toBe(true);
    expect(s.backInRangeMinutes).toBeNull();
  });
  it('needs two points after the meal', () => {
    expect(responseStats([{ minutes: -5, mgdl: 100 }, { minutes: 5, mgdl: 110 }])).toBeNull();
  });
});

describe('helpers', () => {
  it('computes time in range', () => {
    expect(timeInRange([{ mgdl: 60 }, { mgdl: 100 }, { mgdl: 180 }, { mgdl: 200 }])).toBe(0.5);
    expect(timeInRange([])).toBeNull();
  });
  it('finds the reading near a time', () => {
    const r = series([100, 120, 140]);
    expect(readingNear(r, new Date(at.getTime() - 4 * 60000))?.mgdl).toBe(120);
    expect(readingNear(r, new Date(at.getTime() + 60 * 60000))).toBeNull();
  });
  it('formats durations', () => {
    expect(formatDuration(45)).toBe('45 דק׳');
    expect(formatDuration(120)).toBe('2 ש׳');
    expect(formatDuration(130)).toBe('2:10 ש׳');
  });
});
