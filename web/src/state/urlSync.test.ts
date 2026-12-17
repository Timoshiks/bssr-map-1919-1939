import { describe, expect, it } from 'vitest';

import { DEFAULT_DAY_INDEX, isoToDayIndex } from './dateIndex';
import { createDefaultCategories, DEFAULT_CAMERA } from './store';
import {
  buildShareUrl,
  isArticleHistoryState,
  isSheetHistoryState,
  parseInitialUrl,
} from './urlSync';

describe('urlSync (AC-26..29)', () => {
  it('returns default 1919-01-01 state when URL has no params (AC-26)', () => {
    const parsed = parseInitialUrl('');
    expect(parsed.dayIndex).toBe(DEFAULT_DAY_INDEX);
    expect(parsed.camera).toEqual(DEFAULT_CAMERA);
    expect(parsed.activeCategories.size).toBe(6);
    expect(parsed.eventId).toBeNull();
  });

  it('restores valid date, camera, event, and disabled categories (AC-28)', () => {
    const parsed = parseInitialUrl(
      '?d=1939-09-17&lat=53.9006&lng=27.5590&z=7.5&ev=EV-1939-03&cat=military,economy',
    );
    expect(parsed.dayIndex).toBe(isoToDayIndex('1939-09-17'));
    expect(parsed.camera).toEqual({ lat: 53.9006, lng: 27.559, zoom: 7.5 });
    expect(parsed.eventId).toBe('EV-1939-03');
    expect(parsed.activeCategories.has('military')).toBe(false);
    expect(parsed.activeCategories.has('economy')).toBe(false);
    expect(parsed.activeCategories.size).toBe(4);
  });

  it('resets entire state to defaults when date is invalid or out of range (AC-29)', () => {
    for (const qs of [
      '?d=1917-12-31&lat=55&lng=30&z=8&ev=EV-1919-01',
      '?d=1940-01-01&lat=55&lng=30&z=8',
      '?d=1921-02-29&cat=culture',
      '?d=not-a-date&lat=55',
    ]) {
      const parsed = parseInitialUrl(qs);
      expect(parsed.dayIndex).toBe(DEFAULT_DAY_INDEX);
      expect(parsed.camera).toEqual(DEFAULT_CAMERA);
      expect(parsed.eventId).toBeNull();
      expect(parsed.activeCategories.size).toBe(6);
    }
  });

  it('builds share URL containing date, camera, optional ev and disabled cats (AC-27)', () => {
    const cats = createDefaultCategories();
    cats.delete('culture');
    const url = buildShareUrl('https://map.example', '/', {
      dayIndex: isoToDayIndex('1939-09-17') ?? 0,
      camera: { lat: 53.9, lng: 27.56, zoom: 6.2 },
      activeCategories: cats,
      eventId: 'EV-1939-05',
    });
    expect(url).toBe(
      'https://map.example/?d=1939-09-17&lat=53.9000&lng=27.5600&z=6.2&ev=EV-1939-05&cat=culture',
    );
  });

  it('recognizes sheet and article history state markers', () => {
    expect(isSheetHistoryState({ bssrSheet: true })).toBe(true);
    expect(isSheetHistoryState({ bssrArticle: 'EV-1919-01' })).toBe(false);
    expect(isSheetHistoryState(null)).toBe(false);

    expect(isArticleHistoryState({ bssrArticle: 'EV-1919-01' })).toBe(true);
    expect(isArticleHistoryState({ bssrSheet: true })).toBe(false);
    expect(isArticleHistoryState(undefined)).toBe(false);
  });
});
