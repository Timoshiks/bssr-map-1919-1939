export interface SwipeSample {
  dx: number;
  dy: number;
  elapsedMs: number;
}

const MIN_HORIZONTAL_PX = 80;
const MIN_HORIZONTAL_RATIO = 1.8;
const MAX_SWIPE_DURATION_MS = 550;

/**
 * Pure predicate deciding whether a touch gesture inside the article reader
 * is a deliberate horizontal swipe-back (left or right) rather than vertical reading scroll.
 */
export function isHorizontalSwipeBack(sample: SwipeSample): boolean {
  const absX = Math.abs(sample.dx);
  const absY = Math.abs(sample.dy);
  if (sample.elapsedMs <= 0 || sample.elapsedMs > MAX_SWIPE_DURATION_MS) return false;
  if (absX < MIN_HORIZONTAL_PX) return false;
  return absX >= absY * MIN_HORIZONTAL_RATIO;
}
