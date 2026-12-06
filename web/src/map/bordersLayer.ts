import type { FeatureCollection, Geometry } from 'geojson';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { feature } from 'topojson-client';

import type { BordersTopology, RuntimeBorderStage } from '../state/types';

export const BORDERS_SOURCE_ID = 'bssr-borders';
export const BORDERS_FILL_LAYER_ID = 'bssr-fill';
const BORDERS_INNER_BAND_ID = 'bssr-inner-band';
const BORDERS_CASING_ID = 'bssr-casing';
const BORDERS_LINE_SOLID_ID = 'bssr-outline-solid';
const BORDERS_LINE_DASHED_ID = 'bssr-outline-dashed';

const NO_MATCH_FILTER: ['==', ['get', string], string] = ['==', ['get', 'geometry_id'], '__none__'];

export interface BordersLayerController {
  setActiveStage: (stage: RuntimeBorderStage | null) => void;
}

export function addBordersLayers(
  map: MapLibreMap,
  topology: BordersTopology,
  stages: readonly RuntimeBorderStage[],
): BordersLayerController {
  const stageStyleByGeo = new Map<string, 'dashed' | 'solid'>();
  for (const st of stages) {
    if (st.geometry_id) {
      stageStyleByGeo.set(st.geometry_id, st.line_style);
    }
  }

  const decoded = feature(topology, topology.objects.borders);
  const fc: FeatureCollection<Geometry, { geometry_id: string; line_style: 'dashed' | 'solid' }> = {
    type: 'FeatureCollection',
    features: decoded.features.map((f) => {
      const gid = f.properties.geometry_id;
      return {
        type: 'Feature',
        geometry: f.geometry,
        properties: {
          geometry_id: gid,
          line_style: stageStyleByGeo.get(gid) ?? 'solid',
        },
      };
    }),
  };

  map.addSource(BORDERS_SOURCE_ID, {
    type: 'geojson',
    data: fc,
  });

  // Subtle warm atlas tint over BSSR territory so relief & rivers remain crisp beneath
  map.addLayer({
    id: BORDERS_FILL_LAYER_ID,
    type: 'fill',
    source: BORDERS_SOURCE_ID,
    filter: NO_MATCH_FILTER,
    paint: {
      'fill-color': '#F3DFC1',
      'fill-opacity': 0.22,
      'fill-opacity-transition': { duration: 420, delay: 0 },
      'fill-color-transition': { duration: 420, delay: 0 },
    },
  });

  // Soft cartographic inner band (classic printed historical atlas treatment)
  map.addLayer({
    id: BORDERS_INNER_BAND_ID,
    type: 'line',
    source: BORDERS_SOURCE_ID,
    filter: NO_MATCH_FILTER,
    layout: {
      'line-join': 'round',
      'line-cap': 'round',
    },
    paint: {
      'line-color': '#9A2E2E',
      'line-width': 8,
      'line-opacity': 0.22,
      'line-blur': 2,
      'line-width-transition': { duration: 420, delay: 0 },
      'line-opacity-transition': { duration: 420, delay: 0 },
      'line-color-transition': { duration: 420, delay: 0 },
    },
  });

  // Fine paper halo separating the border ink from terrain relief
  map.addLayer({
    id: BORDERS_CASING_ID,
    type: 'line',
    source: BORDERS_SOURCE_ID,
    filter: NO_MATCH_FILTER,
    layout: {
      'line-join': 'round',
      'line-cap': 'round',
    },
    paint: {
      'line-color': '#FAF8F2',
      'line-width': 3.6,
      'line-opacity': 0.85,
      'line-opacity-transition': { duration: 360, delay: 0 },
    },
  });

  map.addLayer({
    id: BORDERS_LINE_SOLID_ID,
    type: 'line',
    source: BORDERS_SOURCE_ID,
    filter: NO_MATCH_FILTER,
    layout: {
      'line-join': 'round',
      'line-cap': 'round',
    },
    paint: {
      'line-color': '#7C1D22',
      'line-width': 1.9,
      'line-opacity': 0.95,
      'line-width-transition': { duration: 360, delay: 0 },
      'line-color-transition': { duration: 360, delay: 0 },
    },
  });

  map.addLayer({
    id: BORDERS_LINE_DASHED_ID,
    type: 'line',
    source: BORDERS_SOURCE_ID,
    filter: NO_MATCH_FILTER,
    layout: {
      'line-join': 'round',
      'line-cap': 'round',
    },
    paint: {
      'line-color': '#7C1D22',
      'line-width': 1.9,
      'line-opacity': 0.95,
      'line-dasharray': [4, 3],
      'line-width-transition': { duration: 360, delay: 0 },
      'line-color-transition': { duration: 360, delay: 0 },
    },
  });

  let lastKey = '__uninitialized__';
  let pulseTimer: ReturnType<typeof setTimeout> | null = null;

  return {
    setActiveStage(stage: RuntimeBorderStage | null): void {
      const geoId = stage?.geometry_id ?? null;
      const lineStyle = stage?.line_style ?? 'solid';
      const nextKey = geoId === null ? '__none__' : `${geoId}:${lineStyle}`;
      if (nextKey === lastKey) return;
      const wasInitialized = lastKey !== '__uninitialized__';
      lastKey = nextKey;

      if (pulseTimer !== null) {
        clearTimeout(pulseTimer);
        pulseTimer = null;
      }

      if (geoId === null) {
        map.setFilter(BORDERS_FILL_LAYER_ID, NO_MATCH_FILTER);
        map.setFilter(BORDERS_INNER_BAND_ID, NO_MATCH_FILTER);
        map.setFilter(BORDERS_CASING_ID, NO_MATCH_FILTER);
        map.setFilter(BORDERS_LINE_SOLID_ID, NO_MATCH_FILTER);
        map.setFilter(BORDERS_LINE_DASHED_ID, NO_MATCH_FILTER);
        return;
      }

      const matchFilter: ['==', ['get', string], string] = ['==', ['get', 'geometry_id'], geoId];
      const isLitbel = geoId === 'BR-1919-03';
      const baseFillOpacity = isLitbel ? 0.28 : 0.22;
      map.setPaintProperty(BORDERS_FILL_LAYER_ID, 'fill-color', isLitbel ? '#2B6CB0' : '#F3DFC1');
      map.setPaintProperty(BORDERS_INNER_BAND_ID, 'line-color', isLitbel ? '#1E4E8C' : '#9A2E2E');
      map.setPaintProperty(BORDERS_LINE_SOLID_ID, 'line-color', isLitbel ? '#1A365D' : '#7C1D22');
      map.setPaintProperty(BORDERS_LINE_DASHED_ID, 'line-color', isLitbel ? '#1A365D' : '#7C1D22');

      map.setFilter(BORDERS_FILL_LAYER_ID, matchFilter);
      map.setFilter(BORDERS_INNER_BAND_ID, matchFilter);
      map.setFilter(BORDERS_CASING_ID, matchFilter);
      if (lineStyle === 'dashed') {
        map.setFilter(BORDERS_LINE_SOLID_ID, NO_MATCH_FILTER);
        map.setFilter(BORDERS_LINE_DASHED_ID, matchFilter);
      } else {
        map.setFilter(BORDERS_LINE_SOLID_ID, matchFilter);
        map.setFilter(BORDERS_LINE_DASHED_ID, NO_MATCH_FILTER);
      }

      // Soft cartographic highlight pulse on stage transitions so newly added lands catch the eye
      if (wasInitialized) {
        map.setPaintProperty(BORDERS_FILL_LAYER_ID, 'fill-opacity', isLitbel ? 0.44 : 0.38);
        map.setPaintProperty(BORDERS_INNER_BAND_ID, 'line-width', 14);
        map.setPaintProperty(BORDERS_INNER_BAND_ID, 'line-opacity', 0.38);
        pulseTimer = setTimeout(() => {
          pulseTimer = null;
          if (map.getLayer(BORDERS_FILL_LAYER_ID)) {
            map.setPaintProperty(BORDERS_FILL_LAYER_ID, 'fill-opacity', baseFillOpacity);
            map.setPaintProperty(BORDERS_INNER_BAND_ID, 'line-width', 8);
            map.setPaintProperty(BORDERS_INNER_BAND_ID, 'line-opacity', 0.22);
          }
        }, 180);
      } else {
        map.setPaintProperty(BORDERS_FILL_LAYER_ID, 'fill-opacity', baseFillOpacity);
      }
    },
  };
}
