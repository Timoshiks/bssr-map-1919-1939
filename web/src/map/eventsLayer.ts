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
        location_name: ev.location_name,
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
      'circle-radius': ['step', ['get', 'point_count'], 14, 10, 17],
      'circle-stroke-width': 2.2,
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
      'text-size': 12,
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
      'icon-size': 0.88,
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

  // Keep major & regional city labels readable above clusters/markers when multiple points share a city
  for (const labelLayer of ['label_city', 'label_city_major']) {
    if (map.getLayer(labelLayer)) {
      map.moveLayer(labelLayer);
    }
  }

  let lastSignature = initialEvents.map((e) => e.id).join(',');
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
    update(events: readonly RuntimeEvent[]): void {
      const nextSignature = events.map((e) => e.id).join(',');
      if (nextSignature === lastSignature) return;
      lastSignature = nextSignature;

      pendingFC = toFeatureCollection(events);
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
