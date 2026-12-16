import { describe, expect, it } from 'vitest';

import { isoToDayIndex } from './dateIndex';
import { spreadCoLocatedEvents } from './spreadMarkers';
import type { RuntimeEvent } from './types';

function makeEv(id: string, date: string, lat: number, lon: number): RuntimeEvent {
  return {
    id,
    date,
    title: id,
    category: 'politics',
    location_name: 'Минск',
    region_historical: 'БССР',
    lat,
    lon,
    description: 'd',
    source_title: 's',
    source_url: 'https://example.org',
    images_count: 1,
    article_path: `events/${id}/article.html`,
    startDayIndex: isoToDayIndex(date) ?? 0,
  };
}

describe('spreadCoLocatedEvents', () => {
  it('keeps isolated events at their exact coordinates', () => {
    const a = makeEv('EV-1', '1924-03-03', 53.9, 27.56);
    const b = makeEv('EV-2', '1924-05-01', 55.19, 30.2);
    const placed = spreadCoLocatedEvents([a, b], new Set(['EV-1']));
    expect(placed).toHaveLength(2);
    expect(placed[0]).toMatchObject({ lon: 27.56, lat: 53.9 });
    expect(placed[1]).toMatchObject({ lon: 30.2, lat: 55.19 });
  });

  it('spreads co-located events into distinct positions around the city', () => {
    const events = [
      makeEv('EV-1', '1919-01-01', 53.9, 27.56),
      makeEv('EV-2', '1919-02-02', 53.9, 27.56),
      makeEv('EV-3', '1919-08-08', 53.901, 27.561),
    ];
    const placed = spreadCoLocatedEvents(events, new Set(['EV-2']));
    expect(placed).toHaveLength(3);
    // Main event is ordered first
    expect(placed[0]?.event.id).toBe('EV-2');
    // All coordinates are pairwise distinct
    const keys = new Set(placed.map((p) => `${p.lat.toFixed(4)},${p.lon.toFixed(4)}`));
    expect(keys.size).toBe(3);
  });
});
