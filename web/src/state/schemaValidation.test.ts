import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { feature } from 'topojson-client';

import type { BordersTopology, EventsJsonPayload } from './types';
import { ALL_CATEGORY_IDS } from './types';

describe('exported public data & budgets (AC-30, NFR-05)', () => {
  const eventsPath = resolve(process.cwd(), 'public/data/events.json');
  const bordersPath = resolve(process.cwd(), 'public/data/borders.topo.json');

  const eventsRaw = readFileSync(eventsPath);
  const bordersRaw = readFileSync(bordersPath);

  it('keeps borders.topo.json under 30 KB gzip and decodes 7 valid polygons + 11 stages', () => {
    const gzBytes = gzipSync(bordersRaw, { level: 9 }).length;
    expect(gzBytes).toBeLessThanOrEqual(30_720);

    const topo = JSON.parse(bordersRaw.toString('utf8')) as BordersTopology;
    expect(topo.type).toBe('Topology');
    expect(topo.stages).toHaveLength(11);
    for (const st of topo.stages) {
      expect(st.sources.length).toBeGreaterThanOrEqual(1);
    }

    const fc = feature(topo, topo.objects.borders);
    expect(fc.type).toBe('FeatureCollection');
    expect(fc.features.length).toBe(7);
  });

  it('keeps events.json under 50 KB gzip with 127 valid events and AC-30 sources', () => {
    const gzBytes = gzipSync(eventsRaw, { level: 9 }).length;
    expect(gzBytes).toBeLessThanOrEqual(51_200);

    const payload = JSON.parse(eventsRaw.toString('utf8')) as EventsJsonPayload;
    const allowedCats = new Set<string>(ALL_CATEGORY_IDS);
    expect(payload.events.length).toBe(127);

    for (const ev of payload.events) {
      expect(allowedCats.has(ev.category)).toBe(true);
      expect(ev.source_url).toMatch(/^https?:\/\//);
      expect(ev.source_title.length).toBeGreaterThan(0);
      expect(ev.article_path).toMatch(/^events\/EV-\d{4}-\d{2}\/article\.html$/);
    }
  });
});
