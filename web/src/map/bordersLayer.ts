import type { FeatureCollection, Geometry } from 'geojson';
import type { ImageSource, Map as MapLibreMap } from 'maplibre-gl';
import { feature } from 'topojson-client';

import { resolveFlagOverlay } from '../state/flagOverlay';
import type { FlagId } from '../state/flagOverlay';
import type { BordersTopology, RuntimeBorderStage } from '../state/types';

export const BORDERS_SOURCE_ID = 'bssr-borders';
export const BORDERS_FILL_LAYER_ID = 'bssr-fill';
export const BORDERS_FLAG_SOURCE_ID = 'bssr-flag-source';
export const BORDERS_FLAG_LAYER_ID = 'bssr-flag-raster';
const BORDERS_INNER_BAND_ID = 'bssr-inner-band';
const BORDERS_CASING_ID = 'bssr-casing';
const BORDERS_LINE_SOLID_ID = 'bssr-outline-solid';
const BORDERS_LINE_DASHED_ID = 'bssr-outline-dashed';

const FLAG_RASTER_OPACITY = 0.72;
const NO_MATCH_FILTER: ['==', ['get', string], string] = ['==', ['get', 'geometry_id'], '__none__'];

export interface BordersLayerController {
  setActiveStage: (stage: RuntimeBorderStage | null, dayIndex: number) => void;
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

  // Historical flag-filled Belarus silhouette raster (sits strictly BELOW event markers & city labels)
  const defaultFlag = resolveFlagOverlay(365, { geometry_id: 'BR-1919-01' });
  if (defaultFlag) {
    map.addSource(BORDERS_FLAG_SOURCE_ID, {
      type: 'image',
      url: defaultFlag.url,
      coordinates: defaultFlag.coordinates,
    });

    map.addLayer({
      id: BORDERS_FLAG_LAYER_ID,
      type: 'raster',
      source: BORDERS_FLAG_SOURCE_ID,
      layout: {
        visibility: 'none',
      },
      paint: {
        'raster-opacity': FLAG_RASTER_OPACITY,
        'raster-fade-duration': 180,
      },
    });
  }

  // Click-hit & vector-fallback polygon fill (stays invisible 0.001 when flag raster is shown so AC-13 taps work)
  map.addLayer({
    id: BORDERS_FILL_LAYER_ID,
    type: 'fill',
    source: BORDERS_SOURCE_ID,
    filter: NO_MATCH_FILTER,
    paint: {
      'fill-color': '#C92F32',
      'fill-opacity': 0.001,
      'fill-opacity-transition': { duration: 280, delay: 0 },
    },
  });

  // Vector border fallback layers (shown only for stages without a separate flag PNG, e.g. BR-1919-02)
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
    },
  });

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
    },
  });

  let lastKey = '__uninitialized__';
  let loadedFlagId: FlagId | null = defaultFlag?.id ?? null;

  return {
    setActiveStage(stage: RuntimeBorderStage | null, dayIndex: number): void {
      const geoId = stage?.geometry_id ?? null;
      const lineStyle = stage?.line_style ?? 'solid';
      const flagSpec = resolveFlagOverlay(dayIndex, stage);
      const nextKey = `${geoId ?? '__none__'}:${lineStyle}:${flagSpec?.id ?? '__vec__'}`;
      if (nextKey === lastKey) return;
      lastKey = nextKey;

      if (geoId === null) {
        if (map.getLayer(BORDERS_FLAG_LAYER_ID)) {
          map.setLayoutProperty(BORDERS_FLAG_LAYER_ID, 'visibility', 'none');
        }
        map.setFilter(BORDERS_FILL_LAYER_ID, NO_MATCH_FILTER);
        map.setFilter(BORDERS_INNER_BAND_ID, NO_MATCH_FILTER);
        map.setFilter(BORDERS_CASING_ID, NO_MATCH_FILTER);
        map.setFilter(BORDERS_LINE_SOLID_ID, NO_MATCH_FILTER);
        map.setFilter(BORDERS_LINE_DASHED_ID, NO_MATCH_FILTER);
        return;
      }

      const matchFilter: ['==', ['get', string], string] = ['==', ['get', 'geometry_id'], geoId];
      map.setFilter(BORDERS_FILL_LAYER_ID, matchFilter);

      if (flagSpec && map.getLayer(BORDERS_FLAG_LAYER_ID)) {
        const imgSrc = map.getSource<ImageSource>(BORDERS_FLAG_SOURCE_ID);
        if (imgSrc && loadedFlagId !== flagSpec.id) {
          imgSrc.updateImage({
            url: flagSpec.url,
            coordinates: flagSpec.coordinates,
          });
          loadedFlagId = flagSpec.id;
        }
        map.setLayoutProperty(BORDERS_FLAG_LAYER_ID, 'visibility', 'visible');
        map.setPaintProperty(BORDERS_FILL_LAYER_ID, 'fill-opacity', 0.001);
        map.setFilter(BORDERS_INNER_BAND_ID, NO_MATCH_FILTER);
        map.setFilter(BORDERS_CASING_ID, NO_MATCH_FILTER);
        map.setFilter(BORDERS_LINE_SOLID_ID, NO_MATCH_FILTER);
        map.setFilter(BORDERS_LINE_DASHED_ID, NO_MATCH_FILTER);
        return;
      }

      // Fallback semi-transparent red vector border for stages without a separate flag PNG (BR-1919-02)
      if (map.getLayer(BORDERS_FLAG_LAYER_ID)) {
        map.setLayoutProperty(BORDERS_FLAG_LAYER_ID, 'visibility', 'none');
      }
      map.setPaintProperty(BORDERS_FILL_LAYER_ID, 'fill-color', '#C92F32');
      map.setPaintProperty(BORDERS_FILL_LAYER_ID, 'fill-opacity', 0.48);
      map.setFilter(BORDERS_INNER_BAND_ID, matchFilter);
      map.setFilter(BORDERS_CASING_ID, matchFilter);
      if (lineStyle === 'dashed') {
        map.setFilter(BORDERS_LINE_SOLID_ID, NO_MATCH_FILTER);
        map.setFilter(BORDERS_LINE_DASHED_ID, matchFilter);
      } else {
        map.setFilter(BORDERS_LINE_SOLID_ID, matchFilter);
        map.setFilter(BORDERS_LINE_DASHED_ID, NO_MATCH_FILTER);
      }
    },
  };
}
