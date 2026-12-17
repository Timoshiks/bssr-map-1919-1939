import { computed, signal } from '@preact/signals';

import {
  dayIndexToYear,
  DEFAULT_DAY_INDEX,
  isoToDayIndex,
  MAX_YEAR,
  MIN_YEAR,
  yearBounds,
} from './dateIndex';
import { ALL_CATEGORY_IDS } from './types';
import type {
  ActivePanel,
  BorderStageRaw,
  CategoryId,
  EventIndexItem,
  MapCamera,
  RuntimeBorderStage,
  RuntimeEvent,
} from './types';

export const DEFAULT_CAMERA: MapCamera = {
  lat: 53.7,
  lng: 27.56,
  zoom: 5.8,
};

export function createDefaultCategories(): Set<CategoryId> {
  return new Set<CategoryId>(ALL_CATEGORY_IDS);
}

/** Pure visibility predicate for AC-16, AC-17 and AC-24. */
export function isEventVisible(
  dayIndex: number,
  ev: Pick<RuntimeEvent, 'category' | 'startDayIndex' | 'endDayIndex'>,
  enabledCategories: ReadonlySet<CategoryId>,
): boolean {
  if (!enabledCategories.has(ev.category)) return false;
  if (ev.endDayIndex !== undefined) {
    return dayIndex >= ev.startDayIndex && dayIndex <= ev.endDayIndex;
  }
  return Math.abs(dayIndex - ev.startDayIndex) <= 30;
}

export function findActiveBorderStage(
  dayIndex: number,
  stages: readonly RuntimeBorderStage[],
): RuntimeBorderStage | null {
  for (const st of stages) {
    if (dayIndex >= st.validFromIndex && dayIndex <= st.validToIndex) {
      return st;
    }
  }
  return null;
}

/**
 * Sorted unique dayIndex key dates: all border version starts + start dates of events
 * belonging to currently enabled categories (AC-08, brief.md revision).
 */
export function computeKeyDates(
  stages: readonly RuntimeBorderStage[],
  events: readonly RuntimeEvent[],
  enabledCategories: ReadonlySet<CategoryId>,
): number[] {
  const unique = new Set<number>();
  for (const st of stages) {
    unique.add(st.validFromIndex);
  }
  for (const ev of events) {
    if (enabledCategories.has(ev.category)) {
      unique.add(ev.startDayIndex);
    }
  }
  return Array.from(unique).sort((a, b) => a - b);
}

export function findAdjacentKeyDate(
  currentDay: number,
  keyDates: readonly number[],
  direction: 'prev' | 'next',
): number | null {
  if (direction === 'prev') {
    for (let i = keyDates.length - 1; i >= 0; i -= 1) {
      const candidate = keyDates[i];
      if (candidate !== undefined && candidate < currentDay) return candidate;
    }
    return null;
  }
  for (const candidate of keyDates) {
    if (candidate > currentDay) return candidate;
  }
  return null;
}

export interface YearBorderGroup {
  year: number;
  firstDayIndex: number;
  stages: RuntimeBorderStage[];
}

export function groupBorderStagesByYear(stages: readonly RuntimeBorderStage[]): YearBorderGroup[] {
  const map = new Map<number, RuntimeBorderStage[]>();
  for (const st of stages) {
    const yr = Number(st.valid_from.slice(0, 4));
    const list = map.get(yr);
    if (list) {
      list.push(st);
    } else {
      map.set(yr, [st]);
    }
  }
  const groups: YearBorderGroup[] = [];
  for (const [year, list] of Array.from(map.entries()).sort((a, b) => a[0] - b[0])) {
    const first = list[0];
    if (first) {
      groups.push({
        year,
        firstDayIndex: first.validFromIndex,
        stages: list,
      });
    }
  }
  return groups;
}

export function hydrateEvents(raw: readonly EventIndexItem[]): RuntimeEvent[] {
  const out: RuntimeEvent[] = [];
  for (const item of raw) {
    const startIdx = isoToDayIndex(item.date);
    if (startIdx === null) continue;
    const endIdx = item.end_date ? isoToDayIndex(item.end_date) : null;
    out.push({
      ...item,
      startDayIndex: startIdx,
      endDayIndex: endIdx !== null && endIdx > startIdx ? endIdx : undefined,
    });
  }
  return out;
}

export function hydrateBorderStages(raw: readonly BorderStageRaw[]): RuntimeBorderStage[] {
  const out: RuntimeBorderStage[] = [];
  for (const st of raw) {
    const fromIdx = isoToDayIndex(st.valid_from);
    const toIdx = isoToDayIndex(st.valid_to);
    if (fromIdx === null || toIdx === null) continue;
    out.push({
      ...st,
      validFromIndex: fromIdx,
      validToIndex: toIdx,
    });
  }
  return out.sort((a, b) => a.validFromIndex - b.validFromIndex);
}

export interface YearSummary {
  year: number;
  eventCount: number;
  borderStages: RuntimeBorderStage[];
}

export function getEventsInYear(
  year: number,
  events: readonly RuntimeEvent[],
  enabledCategories: ReadonlySet<CategoryId>,
): RuntimeEvent[] {
  const { start, end } = yearBounds(year);
  return events
    .filter(
      (ev) =>
        enabledCategories.has(ev.category) && ev.startDayIndex >= start && ev.startDayIndex <= end,
    )
    .sort((a, b) => a.startDayIndex - b.startDayIndex);
}

export function getBorderStagesInYear(
  year: number,
  stages: readonly RuntimeBorderStage[],
): RuntimeBorderStage[] {
  const { start, end } = yearBounds(year);
  return stages.filter((st) => st.validFromIndex >= start && st.validFromIndex <= end);
}

const MAIN_EVENT_CATEGORY_RANK: Record<CategoryId, number> = {
  borders: 0,
  politics: 1,
  military: 2,
  economy: 3,
  culture: 4,
  society: 5,
};

/**
 * Picks the main representative event in a year when the user is in `years` mode:
 * prefers an event on the exact representative day (highest category priority),
 * otherwise the highest-priority category event in that year (tie-broken by proximity to `day`).
 */
export function pickMainEventForYear(
  yearEvents: readonly RuntimeEvent[],
  day: number,
): RuntimeEvent | null {
  if (yearEvents.length === 0) return null;

  const sameDay = yearEvents.filter((ev) => ev.startDayIndex === day);
  const pool = sameDay.length > 0 ? sameDay : yearEvents;

  let best = pool[0]!;
  for (let i = 1; i < pool.length; i += 1) {
    const candidate = pool[i]!;
    const rankDiff =
      MAIN_EVENT_CATEGORY_RANK[candidate.category] - MAIN_EVENT_CATEGORY_RANK[best.category];
    if (rankDiff < 0) {
      best = candidate;
    } else if (
      rankDiff === 0 &&
      Math.abs(candidate.startDayIndex - day) < Math.abs(best.startDayIndex - day)
    ) {
      best = candidate;
    }
  }
  return best;
}

/**
 * Returns the single highlighted ("main") event ID for the current year/view
 * so exactly 1 pin is emphasized in red on the map per year.
 */
export function computeMainEventIds(events: readonly RuntimeEvent[], day: number): Set<string> {
  const ids = new Set<string>();
  const mainEv = pickMainEventForYear(events, day);
  if (mainEv) {
    ids.add(mainEv.id);
  }
  return ids;
}

/**
 * When the user drags the year slider to `year`, jump to the first border change in that year
 * (if any), else the first enabled event in that year, else Jan 1 of that year.
 */
export function pickRepresentativeDayForYear(
  year: number,
  stages: readonly RuntimeBorderStage[],
  events: readonly RuntimeEvent[],
  enabledCategories: ReadonlySet<CategoryId>,
): number {
  // In 1920 show Litbel (active 1919-02-27..1920-07-11) on the general year map
  if (year === 1920) {
    return yearBounds(1920).start;
  }
  const yearStages = getBorderStagesInYear(year, stages);
  if (yearStages[0]) return yearStages[0].validFromIndex;
  const yearEvents = getEventsInYear(year, events, enabledCategories);
  if (yearEvents[0]) return yearEvents[0].startDayIndex;
  return yearBounds(year).start;
}

export function buildYearSummaries(
  stages: readonly RuntimeBorderStage[],
  events: readonly RuntimeEvent[],
  enabledCategories: ReadonlySet<CategoryId>,
): YearSummary[] {
  const out: YearSummary[] = [];
  for (let year = MIN_YEAR; year <= MAX_YEAR; year += 1) {
    out.push({
      year,
      eventCount: getEventsInYear(year, events, enabledCategories).length,
      borderStages: getBorderStagesInYear(year, stages),
    });
  }
  return out;
}

// --- Application signals ---
export type TimelineMode = 'years' | 'year_events';
export type AppTheme = 'light' | 'dark';

function readInitialTheme(): AppTheme {
  if (typeof window === 'undefined') return 'light';
  try {
    return window.localStorage.getItem('bssr-theme') === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export const selectedDayIndex = signal<number>(DEFAULT_DAY_INDEX);
export const timelineMode = signal<TimelineMode>('years');
export const mobilePreview = signal<boolean>(false);
export const showModernBelarus = signal<boolean>(false);
export const appTheme = signal<AppTheme>(readInitialTheme());
export const activeCategories = signal<Set<CategoryId>>(createDefaultCategories());
export const selectedPanel = signal<ActivePanel>(null);
export const readerEventId = signal<string | null>(null);
export const mapCamera = signal<MapCamera>({ ...DEFAULT_CAMERA });

export const runtimeEvents = signal<RuntimeEvent[]>([]);
export const borderStages = signal<RuntimeBorderStage[]>([]);
export const dataLoaded = signal<boolean>(false);
export const dataError = signal<string | null>(null);

export const eventsById = computed<Map<string, RuntimeEvent>>(() => {
  const map = new Map<string, RuntimeEvent>();
  for (const ev of runtimeEvents.value) {
    map.set(ev.id, ev);
  }
  return map;
});

export function isEventVisibleInMode(
  dayIndex: number,
  mode: TimelineMode,
  ev: Pick<RuntimeEvent, 'category' | 'startDayIndex' | 'endDayIndex'>,
  enabledCategories: ReadonlySet<CategoryId>,
): boolean {
  if (!enabledCategories.has(ev.category)) return false;
  const evEnd = ev.endDayIndex ?? ev.startDayIndex;
  if (mode === 'years') {
    const { start, end } = yearBounds(dayIndexToYear(dayIndex));
    return ev.startDayIndex <= end && evEnd >= start;
  }
  return dayIndex >= ev.startDayIndex && dayIndex <= evEnd;
}

export const visibleEvents = computed<RuntimeEvent[]>(() =>
  runtimeEvents.value.filter((ev) =>
    isEventVisibleInMode(selectedDayIndex.value, timelineMode.value, ev, activeCategories.value),
  ),
);

export const mainEventIds = computed<Set<string>>(() =>
  computeMainEventIds(visibleEvents.value, selectedDayIndex.value),
);

export const activeBorderStage = computed<RuntimeBorderStage | null>(() =>
  findActiveBorderStage(selectedDayIndex.value, borderStages.value),
);

export const keyDates = computed<number[]>(() =>
  computeKeyDates(borderStages.value, runtimeEvents.value, activeCategories.value),
);

export const prevKeyDate = computed<number | null>(() =>
  findAdjacentKeyDate(selectedDayIndex.value, keyDates.value, 'prev'),
);

export const nextKeyDate = computed<number | null>(() =>
  findAdjacentKeyDate(selectedDayIndex.value, keyDates.value, 'next'),
);

export const borderYearGroups = computed<YearBorderGroup[]>(() =>
  groupBorderStagesByYear(borderStages.value),
);

export const selectedYear = computed<number>(() => dayIndexToYear(selectedDayIndex.value));

export const yearSummaries = computed<YearSummary[]>(() =>
  buildYearSummaries(borderStages.value, runtimeEvents.value, activeCategories.value),
);

export const eventsInSelectedYear = computed<RuntimeEvent[]>(() =>
  getEventsInYear(selectedYear.value, runtimeEvents.value, activeCategories.value),
);

export const borderStagesInSelectedYear = computed<RuntimeBorderStage[]>(() =>
  getBorderStagesInYear(selectedYear.value, borderStages.value),
);

export function selectYear(year: number): void {
  selectedDayIndex.value = pickRepresentativeDayForYear(
    year,
    borderStages.value,
    runtimeEvents.value,
    activeCategories.value,
  );
}

export function toggleMobilePreview(): void {
  mobilePreview.value = !mobilePreview.value;
}

export function toggleModernBelarus(): void {
  showModernBelarus.value = !showModernBelarus.value;
}

export function setAppTheme(next: AppTheme): void {
  appTheme.value = next;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem('bssr-theme', next);
    } catch {
      // Ignore storage errors in restricted WebViews
    }
  }
}

export function toggleCategory(cat: CategoryId): void {
  const next = new Set(activeCategories.value);
  if (next.has(cat)) {
    next.delete(cat);
  } else {
    next.add(cat);
  }
  activeCategories.value = next;
}

export function setAllCategories(enabled: boolean): void {
  activeCategories.value = enabled ? createDefaultCategories() : new Set<CategoryId>();
}
