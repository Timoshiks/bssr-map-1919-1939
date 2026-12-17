import { describe, expect, it } from 'vitest';

import { isHorizontalSwipeBack } from './swipeBack';

describe('isHorizontalSwipeBack', () => {
  it('accepts a decisive swipe right (left-to-right back gesture)', () => {
    expect(isHorizontalSwipeBack({ dx: 110, dy: 18, elapsedMs: 220 })).toBe(true);
  });

  it('accepts a decisive swipe left (right-to-left back gesture)', () => {
    expect(isHorizontalSwipeBack({ dx: -95, dy: -20, elapsedMs: 180 })).toBe(true);
  });

  it('rejects vertical reading scroll with slight horizontal drift', () => {
    expect(isHorizontalSwipeBack({ dx: 85, dy: 120, elapsedMs: 200 })).toBe(false);
  });

  it('rejects short accidental horizontal jitter', () => {
    expect(isHorizontalSwipeBack({ dx: 45, dy: 5, elapsedMs: 120 })).toBe(false);
  });

  it('rejects very slow drags', () => {
    expect(isHorizontalSwipeBack({ dx: 130, dy: 10, elapsedMs: 800 })).toBe(false);
  });
});
