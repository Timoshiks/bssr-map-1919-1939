/**
 * Single owner of calendar math for the 1918-01-01..1939-12-31 range.
 *
 * The app state stores dates as an integer dayIndex (0 = 1918-01-01, 365 = 1919-01-01, 8034 = 1939-12-31).
 * Everything here is UTC-only: local-time Date APIs shift the day for users outside UTC+3.
 */

const MS_PER_DAY = 86_400_000;
const EPOCH_MS = Date.UTC(1918, 0, 1);

export const RANGE_START_ISO = '1918-01-01';
export const RANGE_END_ISO = '1939-12-31';
export const MIN_YEAR = 1918;
export const MAX_YEAR = 1939;
/** Default startup date: 1919-01-01 (dayIndex 365). */
export const DEFAULT_DAY_INDEX = 365;
/** 22 years * 365 + 5 leap days (1920, 1924, 1928, 1932, 1936) - 1. */
export const MAX_DAY_INDEX = 8034;

/** Genitive month names. Intl 'ru' long format appends « г.», which AC-03 does not want. */
const MONTHS_GENITIVE = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
] as const;

const MONTHS_SHORT = [
  'янв',
  'фев',
  'мар',
  'апр',
  'мая',
  'июн',
  'июл',
  'авг',
  'сен',
  'окт',
  'ноя',
  'дек',
] as const;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidDayIndex(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value <= MAX_DAY_INDEX;
}

/**
 * Parses a strict YYYY-MM-DD string. Returns null for malformed input, impossible calendar
 * dates (e.g. 1921-02-29) and dates outside the supported range (AC-29 relies on this).
 */
export function isoToDayIndex(iso: string): number | null {
  const match = ISO_DATE.exec(iso);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const ms = Date.UTC(year, month - 1, day);
  const check = new Date(ms);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }

  const index = (ms - EPOCH_MS) / MS_PER_DAY;
  return isValidDayIndex(index) ? index : null;
}

function toUtcDate(index: number): Date {
  if (!isValidDayIndex(index)) {
    throw new RangeError(`dayIndex out of range: ${index}`);
  }
  return new Date(EPOCH_MS + index * MS_PER_DAY);
}

export function dayIndexToIso(index: number): string {
  return toUtcDate(index).toISOString().slice(0, 10);
}

/** AC-03: «17 сентября 1939». */
export function formatRuLong(index: number): string {
  const date = toUtcDate(index);
  const month = MONTHS_GENITIVE[date.getUTCMonth()];
  if (month === undefined) {
    throw new RangeError(`month out of range for dayIndex ${index}`);
  }
  return `${date.getUTCDate()} ${month} ${date.getUTCFullYear()}`;
}

/** Compact day + short month for year-level event chips, e.g. «17 сен». */
export function formatRuShort(index: number): string {
  const date = toUtcDate(index);
  const month = MONTHS_SHORT[date.getUTCMonth()];
  if (month === undefined) {
    throw new RangeError(`month out of range for dayIndex ${index}`);
  }
  return `${date.getUTCDate()} ${month}`;
}

export function dayIndexToYear(index: number): number {
  return toUtcDate(index).getUTCFullYear();
}

export function yearBounds(year: number): { start: number; end: number } {
  if (!Number.isInteger(year) || year < MIN_YEAR || year > MAX_YEAR) {
    throw new RangeError(`year out of range: ${year}`);
  }
  const start = isoToDayIndex(`${year}-01-01`);
  const end = isoToDayIndex(`${year}-12-31`);
  if (start === null || end === null) {
    throw new RangeError(`failed to compute bounds for year ${year}`);
  }
  return { start, end };
}
