import { describe, expect, it } from 'vitest';
import { clampSheetHeight, resolveSheetSnap } from './sheetSnap';

describe('sheetSnap', () => {
  const half = 360;
  const max = 620;

  it('keeps current state on tiny movement', () => {
    expect(resolveSheetSnap('half', 3, half, max)).toBe('half');
    expect(resolveSheetSnap('expanded', -4, half, max)).toBe('expanded');
  });

  it('expands when dragged upward from half', () => {
    expect(resolveSheetSnap('half', -60, half, max)).toBe('expanded');
  });

  it('closes when dragged downward past threshold from half', () => {
    expect(resolveSheetSnap('half', 90, half, max)).toBe('closed');
    expect(resolveSheetSnap('half', 30, half, max)).toBe('half');
  });

  it('collapses to half or closes when dragged down from expanded', () => {
    expect(resolveSheetSnap('expanded', 80, half, max)).toBe('half');
    expect(resolveSheetSnap('expanded', 450, half, max)).toBe('closed');
  });

  it('clamps height within bounds', () => {
    expect(clampSheetHeight(100, 180, 620)).toBe(180);
    expect(clampSheetHeight(900, 180, 620)).toBe(620);
    expect(clampSheetHeight(400, 180, 620)).toBe(400);
  });
});
