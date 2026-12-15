import { MAX_YEAR, MIN_YEAR } from './dateIndex';

export const YEAR_STEP_PX = 56;
export const EVENT_STEP_PX = 76;
export const DESKTOP_MIN_YEAR_STEP_PX = 36;
export const DESKTOP_MAX_YEAR_STEP_PX = 56;
export const DESKTOP_MIN_EVENT_STEP_PX = 48;
export const DESKTOP_MAX_EVENT_STEP_PX = 76;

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

export interface VerticalTapeLayout {
  tapeTopPx: number;
  needleTopPx: number;
}

/**
 * Picks a static vertical step so all items fit cleanly inside the desktop
 * ruler whenever possible, falling back to minStepPx with minimal scrolling
 * on shorter screens or very dense years.
 */
export function computeDesktopStepPx(
  itemCount: number,
  viewportHeight: number,
  minStepPx: number,
  maxStepPx: number,
  edgePadPx: number = 28,
): number {
  if (itemCount <= 1) return maxStepPx;
  const usable = Math.max(0, viewportHeight - edgePadPx * 2);
  if (usable <= 0) return minStepPx;
  return clamp(Math.floor(usable / (itemCount - 1)), minStepPx, maxStepPx);
}

/**
 * Keeps the vertical ruler static while the active tick is visible, scrolling
 * only the minimum distance needed when the active tick approaches an edge.
 */
export function computeMinimalVerticalScroll(
  currentScrollPx: number,
  viewportHeight: number,
  totalSpanPx: number,
  activeOffsetPx: number,
  edgePadPx: number = 28,
  edgeMarginPx: number = 48,
): number {
  const usable = Math.max(0, viewportHeight - edgePadPx * 2);
  if (totalSpanPx <= usable) return 0;

  const maxScroll = totalSpanPx - usable;
  const safeMargin = Math.min(edgeMarginPx, usable / 3);
  const clampedActive = clamp(activeOffsetPx, 0, totalSpanPx);
  let scroll = clamp(currentScrollPx, 0, maxScroll);

  if (clampedActive < scroll + safeMargin) {
    scroll = clamp(clampedActive - safeMargin, 0, maxScroll);
  } else if (clampedActive > scroll + usable - safeMargin) {
    scroll = clamp(clampedActive - (usable - safeMargin), 0, maxScroll);
  }
  return scroll;
}

/**
 * Computes static/minimally-scrolled vertical tape and needle positions so the
 * ruler dates stay anchored instead of sliding on every selection change.
 */
export function computeVerticalTapeLayout(
  viewportHeight: number,
  totalSpanPx: number,
  activeOffsetPx: number,
  currentScrollPx: number = 0,
  edgePadPx: number = 28,
): VerticalTapeLayout {
  const safeHeight = Math.max(0, viewportHeight);
  const clampedActive = clamp(activeOffsetPx, 0, Math.max(0, totalSpanPx));

  if (totalSpanPx <= 0) {
    const y = Math.min(edgePadPx, safeHeight / 2);
    return { tapeTopPx: y, needleTopPx: y };
  }

  const scroll = computeMinimalVerticalScroll(
    currentScrollPx,
    safeHeight,
    totalSpanPx,
    clampedActive,
    edgePadPx,
  );
  const tapeTopPx = edgePadPx - scroll;
  return {
    tapeTopPx,
    needleTopPx: tapeTopPx + clampedActive,
  };
}
