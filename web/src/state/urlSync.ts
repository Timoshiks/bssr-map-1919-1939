import { dayIndexToIso, DEFAULT_DAY_INDEX, isoToDayIndex } from './dateIndex';
import { createDefaultCategories, DEFAULT_CAMERA } from './store';
import { ALL_CATEGORY_IDS } from './types';
import type { CategoryId, MapCamera } from './types';

export interface ParsedUrlState {
  dayIndex: number;
  camera: MapCamera;
  activeCategories: Set<CategoryId>;
  eventId: string | null;
}

const VALID_CATEGORIES = new Set<string>(ALL_CATEGORY_IDS);
const VALID_EV_ID = /^EV-\d{4}-\d{2}$/;

function defaultParsedState(): ParsedUrlState {
  return {
    dayIndex: DEFAULT_DAY_INDEX,
    camera: { ...DEFAULT_CAMERA },
    activeCategories: createDefaultCategories(),
    eventId: null,
  };
}

function parseFiniteInRange(raw: string | null, min: number, max: number): number | null {
  if (raw === null || raw.trim() === '') return null;
  const num = Number(raw);
  return Number.isFinite(num) && num >= min && num <= max ? num : null;
}

/**
 * Parses URL query parameters (AC-26, AC-28, AC-29).
 * If `?d=` is present and invalid/out-of-range, resets the ENTIRE state to AC-26 defaults.
 */
export function parseInitialUrl(search: string): ParsedUrlState {
  const params = new URLSearchParams(search);
  const rawDate = params.get('d');

  let dayIndex = DEFAULT_DAY_INDEX;
  if (rawDate !== null) {
    const parsedDay = isoToDayIndex(rawDate);
    if (parsedDay === null) {
      return defaultParsedState();
    }
    dayIndex = parsedDay;
  }

  const lat = parseFiniteInRange(params.get('lat'), -85, 85) ?? DEFAULT_CAMERA.lat;
  const lng = parseFiniteInRange(params.get('lng'), -180, 180) ?? DEFAULT_CAMERA.lng;
  const zoom = parseFiniteInRange(params.get('z'), 1, 16) ?? DEFAULT_CAMERA.zoom;

  const activeCategories = createDefaultCategories();
  const rawDisabled = params.get('cat');
  if (rawDisabled) {
    for (const part of rawDisabled.split(',')) {
      const trimmed = part.trim();
      if (VALID_CATEGORIES.has(trimmed)) {
        activeCategories.delete(trimmed as CategoryId);
      }
    }
  }

  const rawEv = params.get('ev');
  const eventId = rawEv !== null && VALID_EV_ID.test(rawEv) ? rawEv : null;

  return {
    dayIndex,
    camera: { lat, lng, zoom },
    activeCategories,
    eventId,
  };
}

export function buildShareUrl(
  origin: string,
  pathname: string,
  state: {
    dayIndex: number;
    camera: MapCamera;
    activeCategories: ReadonlySet<CategoryId>;
    eventId?: string | null | undefined;
  },
): string {
  const params = new URLSearchParams();
  params.set('d', dayIndexToIso(state.dayIndex));
  params.set('lat', state.camera.lat.toFixed(4));
  params.set('lng', state.camera.lng.toFixed(4));
  params.set('z', state.camera.zoom.toFixed(1));

  if (state.eventId) {
    params.set('ev', state.eventId);
  }

  const disabled = ALL_CATEGORY_IDS.filter((id) => !state.activeCategories.has(id));
  if (disabled.length > 0) {
    params.set('cat', disabled.join(','));
  }

  return `${origin}${pathname}?${params.toString()}`;
}

let replaceTimer: ReturnType<typeof setTimeout> | null = null;

export function isSheetHistoryState(state: unknown): boolean {
  return (
    typeof state === 'object' &&
    state !== null &&
    (state as Record<string, unknown>).bssrSheet === true
  );
}

export function isArticleHistoryState(state: unknown): boolean {
  return (
    typeof state === 'object' &&
    state !== null &&
    typeof (state as Record<string, unknown>).bssrArticle === 'string'
  );
}

/**
 * Pushes a same-URL history entry when opening the mobile bottom sheet so mobile Back
 * button / edge-swipe closes the sheet instead of leaving the site.
 */
export function pushSheetHistoryEntry(): boolean {
  if (typeof window === 'undefined') return false;
  if (isSheetHistoryState(window.history.state)) return true;
  try {
    window.history.pushState({ bssrSheet: true }, '', window.location.href);
    return true;
  } catch {
    return false;
  }
}

/**
 * Pushes a same-URL history entry when opening the full article reader so browser Back
 * (desktop button / mobile edge-swipe) closes the article instead of leaving the site.
 */
export function pushArticleHistoryEntry(eventId: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    window.history.pushState({ bssrArticle: eventId }, '', window.location.href);
    return true;
  } catch {
    return false;
  }
}

/** Debounced URL update (>= 400 ms) with Safari SecurityError protection (§0.1). */
export function scheduleUrlReplace(
  getUrlState: () => {
    dayIndex: number;
    camera: MapCamera;
    activeCategories: ReadonlySet<CategoryId>;
    eventId?: string | null | undefined;
  },
  delayMs = 400,
): void {
  if (typeof window === 'undefined') return;
  if (replaceTimer !== null) {
    clearTimeout(replaceTimer);
  }
  replaceTimer = setTimeout(() => {
    replaceTimer = null;
    try {
      const nextUrl = buildShareUrl(
        window.location.origin,
        window.location.pathname,
        getUrlState(),
      );
      window.history.replaceState(window.history.state, '', nextUrl);
    } catch {
      // Safari / embedded WebViews may throw SecurityError on frequent replaceState calls.
    }
  }, delayMs);
}
