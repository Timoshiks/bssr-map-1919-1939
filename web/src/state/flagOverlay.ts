import { isoToDayIndex } from './dateIndex';
import type { RuntimeBorderStage } from './types';

export type FlagId =
  | 'flag-1919-01'
  | 'flag-1919-03'
  | 'flag-1920-02'
  | 'flag-1924-01'
  | 'flag-1926-ssrb'
  | 'flag-1927-bssr'
  | 'flag-1937-bssr'
  | 'flag-1939-bssr';

export type ImageCoordinates = [
  [number, number],
  [number, number],
  [number, number],
  [number, number],
];

export interface FlagOverlaySpec {
  id: FlagId;
  url: string;
  coordinates: ImageCoordinates;
}

/** 11 April 1927 — Constitution of BSSR replaced «ССРБ» flag with «БССР». */
export const FLAG_1927_DAY_INDEX = isoToDayIndex('1927-04-11') ?? 3387;
/** 19 February 1937 — Constitution of BSSR added star + hammer & sickle to «БССР» flag. */
export const FLAG_1937_DAY_INDEX = isoToDayIndex('1937-02-19') ?? 6989;

const FLAG_COORDS: Record<FlagId, ImageCoordinates> = {
  'flag-1919-01': [
    [23.1796, 56.1849],
    [32.96595, 56.1849],
    [32.96595, 51.16092],
    [23.1796, 51.16092],
  ],
  'flag-1919-03': [
    [21.0487, 56.4503],
    [29.90715, 56.4503],
    [29.90715, 51.29229],
    [21.0487, 51.29229],
  ],
  'flag-1920-02': [
    [26.8135, 54.78],
    [29.86127, 54.78],
    [29.86127, 51.30594],
    [26.8135, 51.30594],
  ],
  'flag-1924-01': [
    [26.8135, 56.1849],
    [32.8515, 56.1849],
    [32.8515, 51.29874],
    [26.8135, 51.29874],
  ],
  'flag-1926-ssrb': [
    [26.8135, 56.1849],
    [32.7673, 56.1849],
    [32.7673, 51.17097],
    [26.8135, 51.17097],
  ],
  'flag-1927-bssr': [
    [26.8135, 56.1849],
    [32.77933, 56.1849],
    [32.77933, 51.17112],
    [26.8135, 51.17112],
  ],
  'flag-1937-bssr': [
    [26.8135, 56.1849],
    [32.7673, 56.1849],
    [32.7673, 51.17097],
    [26.8135, 51.17097],
  ],
  'flag-1939-bssr': [
    [21.5928, 56.1849],
    [32.87492, 56.1849],
    [32.87492, 51.1193],
    [21.5928, 51.1193],
  ],
};

function makeSpec(id: FlagId): FlagOverlaySpec {
  return {
    id,
    url: `./flags/${id}.webp`,
    coordinates: FLAG_COORDS[id],
  };
}

/**
 * Resolves the historical flag-filled Belarus silhouette overlay for a given UTC dayIndex
 * and active border stage. Returns null when no separate flag PNG applies (e.g. no-border
 * periods or the 40-day BR-1919-02 truncation which falls back to vector border fill).
 */
export function resolveFlagOverlay(
  dayIndex: number,
  stage: Pick<RuntimeBorderStage, 'geometry_id'> | null,
): FlagOverlaySpec | null {
  const geoId = stage?.geometry_id ?? null;
  if (geoId === null) return null;

  switch (geoId) {
    case 'BR-1919-01':
      return makeSpec('flag-1919-01');
    case 'BR-1919-03':
      return makeSpec('flag-1919-03');
    case 'BR-1920-02':
    case 'BR-1921-01':
      return makeSpec('flag-1920-02');
    case 'BR-1924-01':
      return makeSpec('flag-1924-01');
    case 'BR-1926-01':
      if (dayIndex >= FLAG_1937_DAY_INDEX) return makeSpec('flag-1937-bssr');
      if (dayIndex >= FLAG_1927_DAY_INDEX) return makeSpec('flag-1927-bssr');
      return makeSpec('flag-1926-ssrb');
    case 'BR-1939-01':
      return makeSpec('flag-1939-bssr');
    default:
      return null;
  }
}
