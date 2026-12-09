import { MAX_YEAR, MIN_YEAR } from './dateIndex';

export const YEAR_STEP_PX = 56;
export const EVENT_STEP_PX = 76;

export interface VernierMinorTick {
  key: string;
  offsetPx: number;
}

export function clamp(value: number, min: number, max: number): number {
  if (max <= min) return min;
  return Math.min(Math.max(value, min), max);
}

export function yearToTapeOffset(year: number, stepPx: number = YEAR_STEP_PX): number {
  const bounded = clamp(Math.round(year), MIN_YEAR, MAX_YEAR);
  return (bounded - MIN_YEAR) * stepPx;
}

export function tapeOffsetToYear(offsetPx: number, stepPx: number = YEAR_STEP_PX): number {
  if (stepPx <= 0) return MIN_YEAR;
  const snapped = MIN_YEAR + Math.round(offsetPx / stepPx);
  return clamp(snapped, MIN_YEAR, MAX_YEAR);
}

export function maxYearsTapeOffset(stepPx: number = YEAR_STEP_PX): number {
  return (MAX_YEAR - MIN_YEAR) * stepPx;
}

export function indexToTapeOffset(
  index: number,
  count: number,
  stepPx: number = EVENT_STEP_PX,
): number {
  if (count <= 1) return 0;
  return clamp(Math.round(index), 0, count - 1) * stepPx;
}

export function tapeOffsetToIndex(
  offsetPx: number,
  count: number,
  stepPx: number = EVENT_STEP_PX,
): number {
  if (count <= 1 || stepPx <= 0) return 0;
  return clamp(Math.round(offsetPx / stepPx), 0, count - 1);
}

export function maxEventsTapeOffset(count: number, stepPx: number = EVENT_STEP_PX): number {
  return Math.max(0, count - 1) * stepPx;
}

/** Builds intermediate minor subdivisions strictly between adjacent major ticks. */
export function buildMinorTicks(
  majorCount: number,
  stepPx: number,
  subdivisions: number,
): VernierMinorTick[] {
  if (majorCount <= 1 || subdivisions <= 1 || stepPx <= 0) return [];
  const ticks: VernierMinorTick[] = [];
  for (let i = 0; i < majorCount - 1; i += 1) {
    const basePx = i * stepPx;
    for (let s = 1; s < subdivisions; s += 1) {
      ticks.push({
        key: `${i}-${s}`,
        offsetPx: basePx + (stepPx * s) / subdivisions,
      });
    }
  }
  return ticks;
}
