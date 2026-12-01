import { describe, expect, it } from 'vitest';

import {
  MAX_DAY_INDEX,
  RANGE_END_ISO,
  RANGE_START_ISO,
  dayIndexToIso,
  dayIndexToYear,
  formatRuLong,
  formatRuShort,
  isoToDayIndex,
  yearBounds,
} from './dateIndex';

describe('dateIndex', () => {
  it('maps the range ends to 0 and MAX_DAY_INDEX', () => {
    expect(isoToDayIndex(RANGE_START_ISO)).toBe(0);
    expect(isoToDayIndex(RANGE_END_ISO)).toBe(MAX_DAY_INDEX);
  });

  it('accepts real leap days and rejects impossible dates', () => {
    expect(isoToDayIndex('1920-02-29')).not.toBeNull();
    expect(isoToDayIndex('1921-02-29')).toBeNull();
    expect(isoToDayIndex('1921-04-31')).toBeNull();
  });

  it('rejects out-of-range and malformed input (AC-29)', () => {
    for (const bad of [
      '1918-12-31',
      '1940-01-01',
      '0019-01-01',
      '1939-9-17',
      '1939-09-17T00:00',
      '',
      'abc',
    ]) {
      expect(isoToDayIndex(bad)).toBeNull();
    }
  });

  it('round-trips every day of the range', () => {
    for (let i = 0; i <= MAX_DAY_INDEX; i += 1) {
      expect(isoToDayIndex(dayIndexToIso(i))).toBe(i);
    }
  });

  it('formats in Russian long form without the « г.» suffix (AC-03)', () => {
    const idx = isoToDayIndex('1939-09-17');
    expect(idx).not.toBeNull();
    expect(formatRuLong(idx ?? 0)).toBe('17 сентября 1939');
    expect(formatRuLong(0)).toBe('1 января 1919');
    expect(formatRuLong(MAX_DAY_INDEX)).toBe('31 декабря 1939');
  });

  it('throws on invalid indices instead of returning a wrong date', () => {
    expect(() => dayIndexToIso(-1)).toThrow(RangeError);
    expect(() => dayIndexToIso(MAX_DAY_INDEX + 1)).toThrow(RangeError);
    expect(() => formatRuLong(1.5)).toThrow(RangeError);
  });

  it('computes year bounds and compact day-month labels', () => {
    const b1920 = yearBounds(1920);
    expect(b1920.end - b1920.start + 1).toBe(366);
    const b1939 = yearBounds(1939);
    expect(b1939.end).toBe(MAX_DAY_INDEX);
    expect(dayIndexToYear(b1939.start)).toBe(1939);
    expect(formatRuShort(isoToDayIndex('1939-09-17') ?? 0)).toBe('17 сен');
  });
});
