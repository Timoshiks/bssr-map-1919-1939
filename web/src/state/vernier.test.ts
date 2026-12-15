import { describe, expect, it } from 'vitest';

import {
  buildMinorTicks,
  clamp,
  computeDesktopStepPx,
  computeMinimalVerticalScroll,
  computeVerticalTapeLayout,
  DESKTOP_MAX_EVENT_STEP_PX,
  DESKTOP_MAX_YEAR_STEP_PX,
  DESKTOP_MIN_EVENT_STEP_PX,
  DESKTOP_MIN_YEAR_STEP_PX,
  EVENT_STEP_PX,
  indexToTapeOffset,
  maxEventsTapeOffset,
  maxYearsTapeOffset,
  tapeOffsetToIndex,
  tapeOffsetToYear,
  YEAR_STEP_PX,
  yearToTapeOffset,
} from './vernier';

describe('vernier ruler math', () => {
  it('maps years 1918–1939 symmetrically to pixel offsets and back', () => {
    expect(yearToTapeOffset(1918)).toBe(0);
    expect(yearToTapeOffset(1919)).toBe(YEAR_STEP_PX);
    expect(yearToTapeOffset(1939)).toBe(21 * YEAR_STEP_PX);
    expect(maxYearsTapeOffset()).toBe(1176);

    expect(tapeOffsetToYear(0)).toBe(1918);
    expect(tapeOffsetToYear(27)).toBe(1918);
    expect(tapeOffsetToYear(29)).toBe(1919);
    expect(tapeOffsetToYear(-200)).toBe(1918);
    expect(tapeOffsetToYear(9999)).toBe(1939);
  });

  it('handles event indices across empty, single-item, and multi-item years', () => {
    expect(indexToTapeOffset(0, 0)).toBe(0);
    expect(indexToTapeOffset(0, 1)).toBe(0);
    expect(indexToTapeOffset(3, 5)).toBe(3 * EVENT_STEP_PX);
    expect(maxEventsTapeOffset(0)).toBe(0);
    expect(maxEventsTapeOffset(1)).toBe(0);
    expect(maxEventsTapeOffset(5)).toBe(4 * EVENT_STEP_PX);

    expect(tapeOffsetToIndex(0, 0)).toBe(0);
    expect(tapeOffsetToIndex(150, 1)).toBe(0);
    expect(tapeOffsetToIndex(-40, 5)).toBe(0);
    expect(tapeOffsetToIndex(37, 5)).toBe(0);
    expect(tapeOffsetToIndex(39, 5)).toBe(1);
    expect(tapeOffsetToIndex(9999, 5)).toBe(4);
  });

  it('generates evenly spaced minor ticks only between major ticks', () => {
    expect(buildMinorTicks(0, 56, 4)).toEqual([]);
    expect(buildMinorTicks(1, 56, 4)).toEqual([]);
    const minor = buildMinorTicks(3, 56, 4);
    expect(minor).toHaveLength(6);
    expect(minor.map((t) => t.offsetPx)).toEqual([14, 28, 42, 70, 84, 98]);
    expect(clamp(50, 20, 10)).toBe(20);
  });

  it('keeps desktop vertical ruler static when items fit and scrolls minimally on overflow', () => {
    // 22 years fit inside 856px viewport at 38px/year -> zero scrolling
    const yearStep = computeDesktopStepPx(
      22,
      856,
      DESKTOP_MIN_YEAR_STEP_PX,
      DESKTOP_MAX_YEAR_STEP_PX,
      28,
    );
    expect(yearStep).toBe(38);
    expect(computeVerticalTapeLayout(856, 21 * yearStep, 0, 0, 28)).toEqual({
      tapeTopPx: 28,
      needleTopPx: 28,
    });
    expect(computeVerticalTapeLayout(856, 21 * yearStep, 10 * yearStep, 0, 28)).toEqual({
      tapeTopPx: 28,
      needleTopPx: 28 + 10 * yearStep,
    });
    expect(computeVerticalTapeLayout(856, 21 * yearStep, 21 * yearStep, 0, 28)).toEqual({
      tapeTopPx: 28,
      needleTopPx: 28 + 21 * yearStep,
    });

    // 13 events in 1939 fit inside 856px viewport at 66px/event -> zero scrolling
    const eventStep = computeDesktopStepPx(
      13,
      856,
      DESKTOP_MIN_EVENT_STEP_PX,
      DESKTOP_MAX_EVENT_STEP_PX,
      28,
    );
    expect(eventStep).toBe(66);
    expect(computeMinimalVerticalScroll(0, 856, 12 * eventStep, 10 * eventStep, 28)).toBe(0);

    // Overflow on a shorter 600px viewport: stays at scroll=0 while active is comfortably visible
    expect(computeMinimalVerticalScroll(0, 600, 1176, 300, 28, 48)).toBe(0);
    // Only scrolls minimally once active approaches the bottom edge
    expect(computeMinimalVerticalScroll(0, 600, 1176, 1176, 28, 48)).toBe(632);
  });
});
