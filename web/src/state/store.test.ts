import { describe, expect, it } from 'vitest';

import { isoToDayIndex } from './dateIndex';
import {
  buildYearSummaries,
  computeKeyDates,
  computeMainEventIds,
  createDefaultCategories,
  findActiveBorderStage,
  findAdjacentKeyDate,
  getEventsInYear,
  groupBorderStagesByYear,
  isEventVisible,
  isEventVisibleInMode,
  pickMainEventForYear,
  pickRepresentativeDayForYear,
} from './store';
import type { CategoryId, RuntimeBorderStage, RuntimeEvent } from './types';

function makeEvent(id: string, date: string, category: CategoryId, endDate?: string): RuntimeEvent {
  const startDayIndex = isoToDayIndex(date) ?? 0;
  const endDayIndex = endDate ? (isoToDayIndex(endDate) ?? undefined) : undefined;
  return {
    id,
    date,
    end_date: endDate,
    title: id,
    category,
    location_name: 'Минск',
    region_historical: 'БССР',
    lat: 53.9,
    lon: 27.56,
    description: 'Описание события',
    source_title: 'Источник',
    source_url: 'https://example.com',
    images_count: 3,
    article_path: `events/${id}/article.html`,
    startDayIndex,
    endDayIndex,
  };
}

function makeStage(
  stageId: string,
  from: string,
  to: string,
  geometryId: string | null,
): RuntimeBorderStage {
  return {
    stage_id: stageId,
    title: stageId,
    valid_from: from,
    valid_to: to,
    geometry_id: geometryId,
    line_style: 'solid',
    legal_act: 'Акт',
    description: 'Описание этапа',
    sources: [{ title: 'Источник' }],
    validFromIndex: isoToDayIndex(from) ?? 0,
    validToIndex: isoToDayIndex(to) ?? 0,
  };
}

describe('store pure helpers', () => {
  it('shows single-date events within ±30 days inclusive (AC-16)', () => {
    const cats = createDefaultCategories();
    const ev = makeEvent('EV-1925-01', '1925-05-15', 'politics');
    expect(isEventVisible(ev.startDayIndex - 31, ev, cats)).toBe(false);
    expect(isEventVisible(ev.startDayIndex - 30, ev, cats)).toBe(true);
    expect(isEventVisible(ev.startDayIndex + 30, ev, cats)).toBe(true);
    expect(isEventVisible(ev.startDayIndex + 31, ev, cats)).toBe(false);
  });

  it('shows multi-day events strictly between start and end inclusive (AC-17)', () => {
    const cats = createDefaultCategories();
    const ev = makeEvent('EV-1935-02', '1935-06-20', 'society', '1935-08-31');
    expect(isEventVisible(ev.startDayIndex - 1, ev, cats)).toBe(false);
    expect(isEventVisible(ev.startDayIndex, ev, cats)).toBe(true);
    expect(isEventVisible(ev.endDayIndex ?? 0, ev, cats)).toBe(true);
    expect(isEventVisible((ev.endDayIndex ?? 0) + 1, ev, cats)).toBe(false);
  });

  it('hides events when their category is disabled (AC-24)', () => {
    const cats = createDefaultCategories();
    cats.delete('economy');
    const ev = makeEvent('EV-1930-04', '1930-11-08', 'economy');
    expect(isEventVisible(ev.startDayIndex, ev, cats)).toBe(false);
  });

  it('computes key dates strictly from border starts + active event starts (AC-08, AC-09)', () => {
    const stages = [
      makeStage('BR-1919-01', '1919-01-01', '1919-01-15', 'BR-1919-01'),
      makeStage('BR-1919-03', '1919-02-27', '1920-07-11', null),
    ];
    const events = [
      makeEvent('EV-1920-01', '1920-03-01', 'military'),
      makeEvent('EV-1930-04', '1930-11-08', 'economy'),
    ];
    const cats = createDefaultCategories();
    cats.delete('military');

    const keys = computeKeyDates(stages, events, cats);
    expect(keys).toEqual([
      isoToDayIndex('1919-01-01'),
      isoToDayIndex('1919-02-27'),
      isoToDayIndex('1930-11-08'),
    ]);

    const jan1919 = isoToDayIndex('1919-01-01') ?? 0;
    expect(findAdjacentKeyDate(jan1919, keys, 'prev')).toBeNull();
    expect(findAdjacentKeyDate(jan1919, keys, 'next')).toBe(isoToDayIndex('1919-02-27'));
    expect(findAdjacentKeyDate(isoToDayIndex('1930-11-08') ?? 0, keys, 'next')).toBeNull();
  });

  it('groups border stages by year into 7 distinct timeline targets (§0.3)', () => {
    const stages = [
      makeStage('BR-1919-01', '1919-01-01', '1919-01-15', 'BR-1919-01'),
      makeStage('BR-1919-02', '1919-01-16', '1919-02-26', 'BR-1919-02'),
      makeStage('BR-1919-03', '1919-02-27', '1920-07-11', null),
      makeStage('BR-1921-01', '1921-03-18', '1924-03-02', 'BR-1921-01'),
    ];
    const groups = groupBorderStagesByYear(stages);
    expect(groups.map((g) => [g.year, g.stages.length])).toEqual([
      [1919, 3],
      [1921, 1],
    ]);
    expect(findActiveBorderStage(isoToDayIndex('1919-06-01') ?? 0, stages)?.geometry_id).toBeNull();
  });

  it('builds 22 year summaries (1918–1939) and picks representative day for a year', () => {
    const stages = [makeStage('BR-1924-01', '1924-03-03', '1926-12-05', 'BR-1924-01')];
    const events = [
      makeEvent('EV-1925-01', '1925-07-10', 'politics'),
      makeEvent('EV-1925-02', '1925-09-01', 'culture'),
    ];
    const cats = createDefaultCategories();
    const summaries = buildYearSummaries(stages, events, cats);
    expect(summaries).toHaveLength(22);
    expect(summaries.find((s) => s.year === 1925)?.eventCount).toBe(2);
    expect(getEventsInYear(1925, events, cats).map((e) => e.id)).toEqual([
      'EV-1925-01',
      'EV-1925-02',
    ]);
    expect(pickRepresentativeDayForYear(1924, stages, events, cats)).toBe(
      isoToDayIndex('1924-03-03'),
    );
    expect(pickRepresentativeDayForYear(1925, stages, events, cats)).toBe(
      isoToDayIndex('1925-07-10'),
    );
    expect(pickRepresentativeDayForYear(1930, stages, events, cats)).toBe(
      isoToDayIndex('1930-01-01'),
    );

    const mar1925 = isoToDayIndex('1925-03-01') ?? 0;
    const sep1925 = isoToDayIndex('1925-09-01') ?? 0;
    expect(isEventVisibleInMode(mar1925, 'years', events[1]!, cats)).toBe(true);
    expect(isEventVisibleInMode(mar1925, 'year_events', events[1]!, cats)).toBe(false);
    expect(isEventVisibleInMode(sep1925, 'year_events', events[1]!, cats)).toBe(true);
    expect(isEventVisibleInMode(sep1925 - 5, 'year_events', events[1]!, cats)).toBe(false);
  });

  it('picks the main event for a year by exact day and category priority', () => {
    const evCulture = makeEvent('EV-1926-01', '1926-02-01', 'culture');
    const evBorders = makeEvent('EV-1926-02', '1926-12-06', 'borders');
    const evPolitics = makeEvent('EV-1926-03', '1926-05-01', 'politics');
    const all = [evCulture, evPolitics, evBorders];

    expect(pickMainEventForYear([], isoToDayIndex('1926-01-01') ?? 0)).toBeNull();
    // Exact day match wins when present
    expect(pickMainEventForYear(all, isoToDayIndex('1926-05-01') ?? 0)?.id).toBe('EV-1926-03');
    // Otherwise highest-priority category (borders > politics > culture) wins
    expect(pickMainEventForYear(all, isoToDayIndex('1926-01-01') ?? 0)?.id).toBe('EV-1926-02');
  });

  it('highlights strictly 1 main event per year on the map', () => {
    const evCulture = makeEvent('EV-1926-01', '1926-02-01', 'culture');
    const evBorders = makeEvent('EV-1926-02', '1926-12-06', 'borders');
    const evPolitics = makeEvent('EV-1926-03', '1926-05-01', 'politics');

    const ids1926 = computeMainEventIds(
      [evCulture, evBorders, evPolitics],
      isoToDayIndex('1926-01-01') ?? 0,
    );
    expect([...ids1926]).toEqual(['EV-1926-02']);

    const idsNoBorderYear = computeMainEventIds(
      [evCulture, evPolitics],
      isoToDayIndex('1926-01-01') ?? 0,
    );
    expect([...idsNoBorderYear]).toEqual(['EV-1926-03']);
  });
});
