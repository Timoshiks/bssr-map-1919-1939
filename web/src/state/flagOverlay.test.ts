import { describe, expect, it } from 'vitest';

import { isoToDayIndex } from './dateIndex';
import { resolveFlagOverlay } from './flagOverlay';

function day(iso: string): number {
  const idx = isoToDayIndex(iso);
  if (idx === null) throw new Error(`Invalid test date: ${iso}`);
  return idx;
}

describe('resolveFlagOverlay', () => {
  it('returns null when stage or geometry_id is null or has no PNG', () => {
    expect(resolveFlagOverlay(day('1920-07-15'), null)).toBeNull();
    expect(resolveFlagOverlay(day('1920-07-15'), { geometry_id: null })).toBeNull();
    expect(resolveFlagOverlay(day('1919-01-20'), { geometry_id: 'BR-1919-02' })).toBeNull();
  });

  it('maps distinct territorial silhouettes across 1919–1939', () => {
    expect(resolveFlagOverlay(day('1919-01-01'), { geometry_id: 'BR-1919-01' })?.id).toBe(
      'flag-1919-01',
    );
    expect(resolveFlagOverlay(day('1919-05-01'), { geometry_id: 'BR-1919-03' })?.id).toBe(
      'flag-1919-03',
    );
    expect(resolveFlagOverlay(day('1920-08-01'), { geometry_id: 'BR-1920-02' })?.id).toBe(
      'flag-1920-02',
    );
    expect(resolveFlagOverlay(day('1921-03-18'), { geometry_id: 'BR-1921-01' })?.id).toBe(
      'flag-1920-02',
    );
    expect(resolveFlagOverlay(day('1924-03-03'), { geometry_id: 'BR-1924-01' })?.id).toBe(
      'flag-1924-01',
    );
    expect(resolveFlagOverlay(day('1939-11-14'), { geometry_id: 'BR-1939-01' })?.id).toBe(
      'flag-1939-bssr',
    );
  });

  it('switches 1926–1939 BSSR flag emblems on exact constitutional dates (1927-04-11 & 1937-02-19)', () => {
    expect(resolveFlagOverlay(day('1926-12-06'), { geometry_id: 'BR-1926-01' })?.id).toBe(
      'flag-1926-ssrb',
    );
    expect(resolveFlagOverlay(day('1927-04-10'), { geometry_id: 'BR-1926-01' })?.id).toBe(
      'flag-1926-ssrb',
    );
    expect(resolveFlagOverlay(day('1927-04-11'), { geometry_id: 'BR-1926-01' })?.id).toBe(
      'flag-1927-bssr',
    );
    expect(resolveFlagOverlay(day('1937-02-18'), { geometry_id: 'BR-1926-01' })?.id).toBe(
      'flag-1927-bssr',
    );
    expect(resolveFlagOverlay(day('1937-02-19'), { geometry_id: 'BR-1926-01' })?.id).toBe(
      'flag-1937-bssr',
    );
    expect(resolveFlagOverlay(day('1939-09-17'), { geometry_id: 'BR-1926-01' })?.id).toBe(
      'flag-1937-bssr',
    );
  });
});
