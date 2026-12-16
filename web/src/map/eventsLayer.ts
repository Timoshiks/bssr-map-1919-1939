import type { FeatureCollection, GeoJsonProperties, Point } from 'geojson';
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';

import { spreadCoLocatedEvents } from '../state/spreadMarkers';
import { ALL_CATEGORY_IDS, CATEGORY_META } from '../state/types';
import type { CategoryId, RuntimeEvent } from '../state/types';

export const EVENTS_SOURCE_ID = 'bssr-events';
export const UNCLUSTERED_LAYER_ID = 'unclustered-point';

function toFeatureCollection(
  events: readonly RuntimeEvent[],
  mainEventIds: ReadonlySet<string>,
): FeatureCollection<Point, GeoJsonProperties> {
  const positioned = spreadCoLocatedEvents(events, mainEventIds);
  return {
    type: 'FeatureCollection',
    features: positioned.map(({ event: ev, lon, lat }) => ({
      type: 'Feature',
      id: ev.id,
      geometry: {
        type: 'Point',
        coordinates: [lon, lat],
      },
      properties: {
        id: ev.id,
        category: ev.category,
        title: ev.title,
        location_name: ev.location_name,
        is_main: mainEventIds.has(ev.id),
      },
    })),
  };
}

function registerCategoryIcon(map: MapLibreMap, catId: CategoryId, isMain: boolean): void {
  const imageName = isMain ? `cat-main-${catId}` : `cat-${catId}`;
  if (map.hasImage(imageName)) return;

  const size = 64; // rendered at pixelRatio=2 -> crisp 32x32 CSS px marker
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const meta = CATEGORY_META[catId];
  const center = size / 2;

  ctx.beginPath();
  ctx.arc(center, center, 27, 0, Math.PI * 2);
  ctx.fillStyle = isMain ? '#C62828' : '#202024';
  ctx.fill();
  ctx.lineWidth = isMain ? 5 : 4;
  ctx.strokeStyle = '#FFFFFF';
  ctx.stroke();

  // Draw crisp 24x24 category icon centered inside the pin (NFR-07)
  ctx.save();
  ctx.translate(center - 15, center - 15);
  ctx.scale(1.25, 1.25);
  const path = new Path2D(meta.svgPath);
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke(path);
  ctx.restore();

  const imgData = ctx.getImageData(0, 0, size, size);
  map.addImage(imageName, imgData, { pixelRatio: 2 });
}

export interface EventsLayerController {
  update: (events: readonly RuntimeEvent[], mainEventIds: ReadonlySet<string>) => void;
  destroy: () => void;
}

function buildSignature(
  events: readonly RuntimeEvent[],
  mainEventIds: ReadonlySet<string>,
): string {
  return events.map((e) => (mainEventIds.has(e.id) ? `${e.id}*` : e.id)).join(',');
}

export function addEventsLayers(
  map: MapLibreMap,
  initialEvents: readonly RuntimeEvent[],
  initialMainIds: ReadonlySet<string>,
): EventsLayerController {
  for (const catId of ALL_CATEGORY_IDS) {
    registerCategoryIcon(map, catId, false);
    registerCategoryIcon(map, catId, true);
  }

  map.addSource(EVENTS_SOURCE_ID, {
    type: 'geojson',
    data: toFeatureCollection(initialEvents, initialMainIds),
  });

  map.addLayer({
    id: UNCLUSTERED_LAYER_ID,
    type: 'symbol',
    source: EVENTS_SOURCE_ID,
    layout: {
      'icon-image': [
        'case',
        ['boolean', ['get', 'is_main'], false],
        ['concat', 'cat-main-', ['get', 'category']],
        ['concat', 'cat-', ['get', 'category']],
      ],
      'icon-size': ['case', ['boolean', ['get', 'is_main'], false], 1.05, 0.86],
      'symbol-sort-key': ['case', ['boolean', ['get', 'is_main'], false], 10, 1],
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
      'text-field': ['get', 'location_name'],
      'text-font': ['Noto Sans Bold'],
      'text-size': 11.5,
      'text-anchor': 'top',
      'text-offset': [0, 1.35],
      'text-max-width': 9,
      'text-optional': true,
      'text-allow-overlap': false,
    },
    paint: {
      'text-color': '#18181B',
      'text-halo-color': 'rgba(250, 248, 242, 0.96)',
      'text-halo-width': 2.2,
    },
  });

  // Keep major & regional city labels readable above markers when multiple points share a city
  for (const labelLayer of ['label_city', 'label_city_major']) {
    if (map.getLayer(labelLayer)) {
      map.moveLayer(labelLayer);
    }
  }

  let lastSignature = buildSignature(initialEvents, initialMainIds);
  let rafId: number | null = null;
  let pendingFC: FeatureCollection<Point, GeoJsonProperties> | null = null;

  const flush = (): void => {
    rafId = null;
    if (pendingFC === null) return;
    const fc = pendingFC;
    pendingFC = null;
    const src = map.getSource<GeoJSONSource>(EVENTS_SOURCE_ID);
    if (!src) return;
    void src.setData(fc);
  };

  return {
    update(events: readonly RuntimeEvent[], mainEventIds: ReadonlySet<string>): void {
      const nextSignature = buildSignature(events, mainEventIds);
      if (nextSignature === lastSignature) return;
      lastSignature = nextSignature;

      pendingFC = toFeatureCollection(events, mainEventIds);
      if (rafId === null) {
        rafId = requestAnimationFrame(flush);
      }
    },
    destroy(): void {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      pendingFC = null;
    },
  };
}
