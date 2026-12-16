export type SheetSnap = 'half' | 'expanded';
export type SheetDragOutcome = SheetSnap | 'closed';

/**
 * Resolves the target snap state after a vertical pointer drag on the mobile bottom sheet.
 * `deltaY < 0` means the user dragged upward; `deltaY > 0` means downward.
 */
export function resolveSheetSnap(
  current: SheetSnap,
  deltaY: number,
  halfHeightPx: number,
  maxHeightPx: number,
): SheetDragOutcome {
  if (Math.abs(deltaY) < 6) {
    return current;
  }

  if (current === 'half') {
    if (deltaY <= -40) {
      return 'expanded';
    }
    if (deltaY >= 72) {
      return 'closed';
    }
    return 'half';
  }

  // current === 'expanded'
  const projectedHeight = maxHeightPx - deltaY;
  const closeThreshold = Math.max(120, halfHeightPx * 0.55);
  if (projectedHeight <= closeThreshold) {
    return 'closed';
  }
  if (deltaY >= 40) {
    return 'half';
  }
  return 'expanded';
}

export function clampSheetHeight(
  heightPx: number,
  minHeightPx: number,
  maxHeightPx: number,
): number {
  return Math.max(minHeightPx, Math.min(maxHeightPx, heightPx));
}
