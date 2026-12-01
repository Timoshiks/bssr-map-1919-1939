import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

interface StyleLayer {
  id: string;
  'source-layer'?: string;
  filter?: unknown;
}

interface MapStyle {
  sources: Record<string, unknown>;
  layers: StyleLayer[];
}

describe('public/map-style.json (AC-14)', () => {
  const stylePath = resolve(process.cwd(), 'public/map-style.json');
  const style = JSON.parse(readFileSync(stylePath, 'utf8')) as MapStyle;

  it('contains no boundary or administrative border layers', () => {
    const boundaryLayers = style.layers.filter(
      (l) => l['source-layer'] === 'boundary' || /boundary|admin|disputed|border/i.test(l.id),
    );
    expect(boundaryLayers).toEqual([]);
  });

  it('contains no country or state place labels', () => {
    const serializedFilters = style.layers.map((l) => ({
      id: l.id,
      filter: JSON.stringify(l.filter ?? null),
    }));
    for (const item of serializedFilters) {
      expect(item.id).not.toMatch(/country|state/i);
      expect(item.filter).not.toContain('"country"');
      expect(item.filter).not.toContain('"state"');
    }
  });

  it('filters out modern reservoirs and keeps OpenFreeMap vector source', () => {
    expect(style.sources['openmaptiles']).toBeDefined();
    const water = style.layers.find((l) => l.id === 'water');
    expect(JSON.stringify(water?.filter ?? null)).toContain('"reservoir"');
  });
});
