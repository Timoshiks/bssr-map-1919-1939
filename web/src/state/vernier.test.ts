import { describe, expect, it } from 'vitest';

import {
  buildMinorTicks,
  clamp,
  computeVerticalTapeLayout,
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

  it('clamps vertical desktop ruler so edges never leave dead empty space', () => {
    // 22 years (1176px span) inside an 856px viewport with 28px padding (800px usable)
    const start = computeVerticalTapeLayout(856, 1176, 0, 28);
    expect(start).toEqual({ tapeTopPx: 28, needleTopPx: 28 });

    // Middle year stays centered in the viewport
    const mid = computeVerticalTapeLayout(856, 1176, 560, 28);
    expect(mid).toEqual({ tapeTopPx: -132, needleTopPx: 428 });

    // Final year (1939) sits cleanly at bottom padding (828px), zero dead space below
    const end = computeVerticalTapeLayout(856, 1176, 1176, 28);
    expect(end).toEqual({ tapeTopPx: -348, needleTopPx: 828 });

    // Short list that fits inside the viewport anchors at top padding with zero scroll
    const short = computeVerticalTapeLayout(856, 304, 152, 28);
    expect(short).toEqual({ tapeTopPx: 28, needleTopPx: 180 });
  });
});
