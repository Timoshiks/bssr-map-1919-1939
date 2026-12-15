import { effect } from '@preact/signals';
import type {
  GeoJSONSource,
  Map as MapLibreMap,
  MapGeoJSONFeature,
  MapMouseEvent,
} from 'maplibre-gl';
import { useEffect, useRef, useState } from 'preact/hooks';

import { EmptyState } from '../components/EmptyState';
import {
  activeBorderStage,
  borderStages,
  DEFAULT_CAMERA,
  eventsById,
  eventsInSelectedYear,
  mapCamera,
  mobilePreview,
  pickMainEventForYear,
  selectedDayIndex,
  selectedPanel,
  timelineMode,
  visibleEvents,
} from '../state/store';
import type { BordersTopology } from '../state/types';
import { addBordersLayers, BORDERS_FILL_LAYER_ID } from './bordersLayer';
import {
  addEventsLayers,
  CLUSTERS_LAYER_ID,
  EVENTS_SOURCE_ID,
  UNCLUSTERED_LAYER_ID,
} from './eventsLayer';

interface MapCanvasProps {
  topology: BordersTopology | null;
}

const CLICK_TOLERANCE_PX = 22;

function hasWebGLSupport(): boolean {
  try {
    const c = document.createElement('canvas');
    return Boolean(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

function pickNearestFeature(
  features: readonly MapGeoJSONFeature[],
  map: MapLibreMap,
  clickPoint: { x: number; y: number },
): MapGeoJSONFeature | null {
  let best: MapGeoJSONFeature | null = null;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const f of features) {
    if (f.geometry.type !== 'Point') continue;
    const coords = f.geometry.coordinates;
    const lng = coords[0];
    const lat = coords[1];
    if (lng === undefined || lat === undefined) continue;
    const p = map.project([lng, lat]);
    const dx = p.x - clickPoint.x;
    const dy = p.y - clickPoint.y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestDist) {
      bestDist = d2;
      best = f;
    }
  }
  return best ?? features[0] ?? null;
}

export function MapCanvas({ topology }: MapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !topology) return;

    if (!hasWebGLSupport()) {
      setWebglError(
        'В этом браузере недоступен WebGL для отображения интерактивной карты. Вы можете пользоваться шкалой времени, списком дат и статьями.',
      );
      return;
    }

    let disposed = false;
    let cleanupFns: Array<() => void> = [];

    const boot = async (): Promise<void> => {
      void import('maplibre-gl/dist/maplibre-gl.css');
      const [{ Map: MapLibreMapCtor, AttributionControl, setWorkerUrl }, { default: workerUrl }] =
        await Promise.all([
          import('maplibre-gl'),
          import('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'),
        ]);
      if (disposed) return;

      setWorkerUrl(workerUrl);

      const cam = mapCamera.value;
      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const hasCustomUrlCamera =
        typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('z');
      const shouldIntroFly = !prefersReducedMotion && !hasCustomUrlCamera;

      const map: MapLibreMap = new MapLibreMapCtor({
        container,
        style: './map-style.json',
        center: [cam.lng, cam.lat],
        zoom: shouldIntroFly ? Math.max(3.6, cam.zoom - 1.8) : cam.zoom,
        minZoom: 1.2,
        maxZoom: 16,
        renderWorldCopies: false,
        maxBounds: [
          [-180, -85],
          [180, 85],
        ],
        attributionControl: false,
      });

      mapRef.current = map;
      map.addControl(new AttributionControl({ compact: true }), 'bottom-left');

      const canvas = map.getCanvas();
      const onContextLost = (): void => {
        setWebglError('Потерян графический контекст карты (WebGL). Обновите страницу.');
      };
      canvas.addEventListener('webglcontextlost', onContextLost);

      const onMoveEnd = (): void => {
        const c = map.getCenter();
        mapCamera.value = {
          lat: c.lat,
          lng: c.lng,
          zoom: map.getZoom(),
        };
      };
      map.on('moveend', onMoveEnd);

      map.on('load', () => {
        if (disposed) return;

        if (shouldIntroFly) {
          map.flyTo({
            center: [cam.lng, cam.lat],
            zoom: cam.zoom,
            duration: 1350,
            essential: true,
          });
        }

        const bordersCtrl = addBordersLayers(map, topology, borderStages.value);
        const eventsCtrl = addEventsLayers(map, visibleEvents.value);

        const stopBordersEffect = effect(() => {
          bordersCtrl.setActiveStage(activeBorderStage.value, selectedDayIndex.value);
        });
        const stopEventsEffect = effect(() => {
          eventsCtrl.update(visibleEvents.value);
        });
        const stopResizeEffect = effect(() => {
          void mobilePreview.value;
          requestAnimationFrame(() => {
            map.resize();
            requestAnimationFrame(() => map.resize());
          });
        });

        const handleClusterTap = async (clusterFeature: MapGeoJSONFeature): Promise<void> => {
          const props = clusterFeature.properties as { cluster_id?: number; point_count?: number };
          const clusterId = props.cluster_id;
          const count = props.point_count ?? 10;
          if (clusterId === undefined) return;

          const src = map.getSource<GeoJSONSource>(EVENTS_SOURCE_ID);
          if (!src) return;

          const leaves = await src.getClusterLeaves(clusterId, count, 0);
          const ids: string[] = [];
          let minLng = Infinity;
          let maxLng = -Infinity;
          let minLat = Infinity;
          let maxLat = -Infinity;

          for (const leaf of leaves) {
            const evId = (leaf.properties as { id?: string } | null)?.id;
            if (evId) ids.push(evId);
            if (leaf.geometry.type === 'Point') {
              const lng = leaf.geometry.coordinates[0];
              const lat = leaf.geometry.coordinates[1];
              if (lng !== undefined && lat !== undefined) {
                if (lng < minLng) minLng = lng;
                if (lng > maxLng) maxLng = lng;
                if (lat < minLat) minLat = lat;
                if (lat > maxLat) maxLat = lat;
              }
            }
          }

          const sameCoords = maxLng - minLng < 1e-5 && maxLat - minLat < 1e-5;
          let expansionZoom: number;
          try {
            expansionZoom = await src.getClusterExpansionZoom(clusterId);
          } catch {
            expansionZoom = 17;
          }

          if (sameCoords || expansionZoom > 16) {
            selectedPanel.value = { type: 'cluster', eventIds: ids };
            return;
          }

          map.fitBounds(
            [
              [minLng, minLat],
              [maxLng, maxLat],
            ],
            {
              padding: { top: 76, right: 40, bottom: 170, left: 40 },
              maxZoom: 14,
              duration: 450,
            },
          );
        };

        const onMapClick = (e: MapMouseEvent): void => {
          const bbox: [[number, number], [number, number]] = [
            [e.point.x - CLICK_TOLERANCE_PX, e.point.y - CLICK_TOLERANCE_PX],
            [e.point.x + CLICK_TOLERANCE_PX, e.point.y + CLICK_TOLERANCE_PX],
          ];
          const hits = map.queryRenderedFeatures(bbox, {
            layers: [UNCLUSTERED_LAYER_ID, CLUSTERS_LAYER_ID],
          });

          if (hits.length > 0) {
            const target = pickNearestFeature(hits, map, e.point);
            if (target?.layer?.id === UNCLUSTERED_LAYER_ID) {
              const evId = (target.properties as { id?: string } | null)?.id;
              if (evId) {
                selectedPanel.value = { type: 'event', eventId: evId };
              }
              return;
            }
            if (target?.layer?.id === CLUSTERS_LAYER_ID) {
              void handleClusterTap(target);
              return;
            }
          }

          // Tap on open map while sheet is open closes the sheet without opening border sheet (§0.5)
          if (selectedPanel.value !== null) {
            selectedPanel.value = null;
            return;
          }

          const borderHits = map.queryRenderedFeatures(e.point, {
            layers: [BORDERS_FILL_LAYER_ID],
          });
          if (borderHits.length > 0 && activeBorderStage.value) {
            selectedPanel.value = {
              type: 'border',
              stageId: activeBorderStage.value.stage_id,
            };
          }
        };

        const onMouseMove = (e: MapMouseEvent): void => {
          const hits = map.queryRenderedFeatures(e.point, {
            layers: [UNCLUSTERED_LAYER_ID, CLUSTERS_LAYER_ID, BORDERS_FILL_LAYER_ID],
          });
          canvas.style.cursor = hits.length > 0 ? 'pointer' : '';
        };

        map.on('click', onMapClick);
        map.on('mousemove', onMouseMove);

        cleanupFns.push(
          stopBordersEffect,
          stopEventsEffect,
          stopResizeEffect,
          () => eventsCtrl.destroy(),
          () => map.off('click', onMapClick),
          () => map.off('mousemove', onMouseMove),
        );
      });

      cleanupFns.push(
        () => canvas.removeEventListener('webglcontextlost', onContextLost),
        () => map.off('moveend', onMoveEnd),
        () => {
          mapRef.current = null;
          map.remove();
        },
      );
    };

    void boot().catch((err: unknown) => {
      console.error('Map initialization failed', err);
      if (!disposed) {
        setWebglError('Не удалось загрузить карту. Проверьте подключение к сети.');
      }
    });

    return () => {
      disposed = true;
      for (const fn of cleanupFns) fn();
      cleanupFns = [];
    };
  }, [topology]);

  const panel = selectedPanel.value;
  const mode = timelineMode.value;
  const day = selectedDayIndex.value;
  const yearEvents = eventsInSelectedYear.value;

  const sliderEvent =
    mode === 'year_events' && yearEvents.length > 0
      ? (yearEvents.find((ev) => ev.startDayIndex === day) ??
        yearEvents.reduce((best, ev) =>
          Math.abs(ev.startDayIndex - day) < Math.abs(best.startDayIndex - day) ? ev : best,
        ))
      : null;

  const panelEvent = panel?.type === 'event' ? (eventsById.value.get(panel.eventId) ?? null) : null;
  const focusedEvent =
    mode === 'year_events'
      ? (sliderEvent ?? panelEvent)
      : (panelEvent ?? pickMainEventForYear(yearEvents, day));

  const handleRecenterClick = (): void => {
    const map = mapRef.current;
    if (!map) return;
    if (focusedEvent) {
      map.flyTo({
        center: [focusedEvent.lon, focusedEvent.lat],
        zoom: Math.max(map.getZoom(), 9.5),
        duration: 850,
      });
      return;
    }
    map.flyTo({
      center: [DEFAULT_CAMERA.lng, DEFAULT_CAMERA.lat],
      zoom: DEFAULT_CAMERA.zoom,
      duration: 750,
    });
  };

  return (
    <div class="map-stage">
      <div
        ref={containerRef}
        class="map-container"
        aria-label="Историческая карта БССР 1919–1939"
      />
      {!webglError && (
        <div class="map-zoom-stack" role="group" aria-label="Управление картой">
          <button
            type="button"
            class={`map-fab-btn ${focusedEvent ? 'is-target-event' : ''}`}
            aria-label={
              focusedEvent
                ? mode === 'years' && !panel
                  ? `К главному событию года: ${focusedEvent.title}`
                  : `Приблизить к событию: ${focusedEvent.location_name}`
                : 'Вернуть карту к Беларуси'
            }
            title={
              focusedEvent
                ? mode === 'years' && !panel
                  ? `Главное событие года: ${focusedEvent.location_name}`
                  : `К событию (${focusedEvent.location_name})`
                : 'К Беларуси'
            }
            onClick={handleRecenterClick}
          >
            <svg
              width="19"
              height="19"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.9"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="3" />
              <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
            </svg>
          </button>
          <button
            type="button"
            class="map-fab-btn"
            aria-label="Приблизить"
            onClick={() => mapRef.current?.zoomIn({ duration: 220 })}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              aria-hidden="true"
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
          </button>
          <button
            type="button"
            class="map-fab-btn"
            aria-label="Отдалить"
            onClick={() => mapRef.current?.zoomOut({ duration: 220 })}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              aria-hidden="true"
            >
              <path d="M5 12h14" />
            </svg>
          </button>
        </div>
      )}
      {webglError && (
        <div class="webgl-fallback" role="alert">
          {webglError}
        </div>
      )}
      {webglError && (
        <div class="status-card" role="alert">
          <EmptyState
            icon="alert"
            title="Интерактивная карта недоступна"
            description={webglError}
          />
        </div>
      )}
    </div>
  );
}
