import type { FeatureCollection, GeoJsonProperties, Point } from 'geojson';
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl';

import { ALL_CATEGORY_IDS, CATEGORY_META } from '../state/types';
import type { CategoryId, RuntimeEvent } from '../state/types';

export const EVENTS_SOURCE_ID = 'bssr-events';
export const CLUSTERS_LAYER_ID = 'clusters';
export const CLUSTER_COUNT_LAYER_ID = 'cluster-count';
export const UNCLUSTERED_LAYER_ID = 'unclustered-point';

function toFeatureCollection(
  events: readonly RuntimeEvent[],
): FeatureCollection<Point, GeoJsonProperties> {
  return {
    type: 'FeatureCollection',
    features: events.map((ev) => ({
      type: 'Feature',
      id: ev.id,
      geometry: {
        type: 'Point',
        coordinates: [ev.lon, ev.lat],
      },
      properties: {
        id: ev.id,
        category: ev.category,
        title: ev.title,
      },
    })),
  };
}

function registerCategoryIcon(map: MapLibreMap, catId: CategoryId): void {
  const imageName = `cat-${catId}`;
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
  ctx.fillStyle = '#202024';
  ctx.fill();
  ctx.lineWidth = 4;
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
  update: (events: readonly RuntimeEvent[]) => void;
  destroy: () => void;
}

export function addEventsLayers(
  map: MapLibreMap,
  initialEvents: readonly RuntimeEvent[],
): EventsLayerController {
  for (const catId of ALL_CATEGORY_IDS) {
    registerCategoryIcon(map, catId);
  }

  map.addSource(EVENTS_SOURCE_ID, {
    type: 'geojson',
    data: toFeatureCollection(initialEvents),
    cluster: true,
    clusterRadius: 40,
    clusterMaxZoom: 16,
  });

  map.addLayer({
    id: CLUSTERS_LAYER_ID,
    type: 'circle',
    source: EVENTS_SOURCE_ID,
    filter: ['has', 'point_count'],
    paint: {
      'circle-color': ['step', ['get', 'point_count'], '#202024', 10, '#141416'],
      'circle-radius': ['step', ['get', 'point_count'], 17, 10, 21],
      'circle-stroke-width': 2.5,
      'circle-stroke-color': '#FFFFFF',
    },
  });

  map.addLayer({
    id: CLUSTER_COUNT_LAYER_ID,
    type: 'symbol',
    source: EVENTS_SOURCE_ID,
    filter: ['has', 'point_count'],
    layout: {
      'text-field': ['get', 'point_count_abbreviated'],
      'text-font': ['Noto Sans Bold'],
      'text-size': 13,
      'text-allow-overlap': true,
    },
    paint: {
      'text-color': '#FFFFFF',
    },
  });

  map.addLayer({
    id: UNCLUSTERED_LAYER_ID,
    type: 'symbol',
    source: EVENTS_SOURCE_ID,
    filter: ['!', ['has', 'point_count']],
    layout: {
      'icon-image': ['concat', 'cat-', ['get', 'category']],
      'icon-size': 0.92,
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
    },
  });

  let lastSignature = initialEvents.map((e) => e.id).join(',');
  let inFlight = false;
  let pendingFC: FeatureCollection<Point, GeoJsonProperties> | null = null;

  const flush = (fc: FeatureCollection<Point, GeoJsonProperties>): void => {
    const src = map.getSource<GeoJSONSource>(EVENTS_SOURCE_ID);
    if (!src) return;
    inFlight = true;
    void src.setData(fc);
  };

  const onSourceData = (e: { sourceId: string; isSourceLoaded?: boolean }): void => {
    if (e.sourceId !== EVENTS_SOURCE_ID || !e.isSourceLoaded) return;
    inFlight = false;
    if (pendingFC !== null) {
      const next = pendingFC;
      pendingFC = null;
      flush(next);
    }
  };

  map.on('sourcedata', onSourceData);

  return {
    update(events: readonly RuntimeEvent[]): void {
      const nextSignature = events.map((e) => e.id).join(',');
      if (nextSignature === lastSignature) return;
      lastSignature = nextSignature;

      const nextFC = toFeatureCollection(events);
      if (inFlight) {
        pendingFC = nextFC;
        return;
      }
      flush(nextFC);
    },
    destroy(): void {
      map.off('sourcedata', onSourceData);
      pendingFC = null;
    },
  };
}
