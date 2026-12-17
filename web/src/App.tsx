import { effect } from '@preact/signals';
import { useEffect, useState } from 'preact/hooks';

import { ArticleReader } from './components/ArticleReader';
import { BorderSheet } from './components/BorderSheet';
import { ClusterList } from './components/ClusterList';
import { EmptyState } from './components/EmptyState';
import { EventSheet } from './components/EventSheet';
import { NoBorderBanner } from './components/NoBorderBanner';
import { TimelineBar } from './components/TimelineBar';
import { TopBar } from './components/TopBar';
import { MapCanvas } from './map/MapCanvas';
import {
  activeCategories,
  appTheme,
  borderStages,
  dataError,
  dataLoaded,
  eventsById,
  hydrateBorderStages,
  hydrateEvents,
  mapCamera,
  mobilePreview,
  readerEventId,
  runtimeEvents,
  selectedDayIndex,
  selectedPanel,
} from './state/store';
import type { BordersTopology, EventsJsonPayload } from './state/types';
import {
  isArticleHistoryState,
  isSheetHistoryState,
  parseInitialUrl,
  pushSheetHistoryEntry,
  scheduleUrlReplace,
} from './state/urlSync';

export function App() {
  const [topology, setTopology] = useState<BordersTopology | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    const initial = parseInitialUrl(window.location.search);
    selectedDayIndex.value = initial.dayIndex;
    mapCamera.value = initial.camera;
    activeCategories.value = initial.activeCategories;

    const stopUrlSync = effect(() => {
      const dayIndex = selectedDayIndex.value;
      const camera = mapCamera.value;
      const cats = activeCategories.value;
      const panel = selectedPanel.value;
      if (!dataLoaded.value) return;

      scheduleUrlReplace(() => ({
        dayIndex,
        camera,
        activeCategories: cats,
        eventId: panel?.type === 'event' ? panel.eventId : undefined,
      }));
    });

    return () => {
      stopUrlSync();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const initial = parseInitialUrl(window.location.search);

    const loadAll = async (): Promise<void> => {
      try {
        dataError.value = null;
        const [evRes, topoRes] = await Promise.all([
          fetch('./data/events.json'),
          fetch('./data/borders.topo.json'),
        ]);
        if (!evRes.ok || !topoRes.ok) {
          throw new Error(`HTTP error: ${evRes.status} / ${topoRes.status}`);
        }
        const evPayload = (await evRes.json()) as EventsJsonPayload;
        const topoPayload = (await topoRes.json()) as BordersTopology;
        if (cancelled) return;

        runtimeEvents.value = hydrateEvents(evPayload.events);
        borderStages.value = hydrateBorderStages(topoPayload.stages);
        setTopology(topoPayload);
        dataLoaded.value = true;

        if (initial.eventId && eventsById.value.has(initial.eventId)) {
          selectedPanel.value = { type: 'event', eventId: initial.eventId };
        }
      } catch (err) {
        console.error('Failed to load historical datasets', err);
        if (!cancelled) {
          dataError.value = 'Не удалось загрузить исторические данные';
        }
      }
    };

    void loadAll();

    return () => {
      cancelled = true;
    };
  }, [reloadNonce]);

  const panel = selectedPanel.value;
  const lookup = eventsById.value;
  const activeEvent = panel?.type === 'event' ? (lookup.get(panel.eventId) ?? null) : null;
  const activeStagePanel =
    panel?.type === 'border'
      ? (borderStages.value.find((s) => s.stage_id === panel.stageId) ?? null)
      : null;
  const readerEvent = readerEventId.value ? (lookup.get(readerEventId.value) ?? null) : null;

  const isMobilePreview = mobilePreview.value;
  const theme = appTheme.value;
  const hasOpenSheet = panel !== null;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const isMobileViewport = window.innerWidth < 768 || isMobilePreview;
    if (!isMobileViewport) return;

    if (hasOpenSheet) {
      pushSheetHistoryEntry();
    } else if (isSheetHistoryState(window.history.state)) {
      window.history.back();
    }
  }, [hasOpenSheet, isMobilePreview]);

  useEffect(() => {
    const onPopState = (): void => {
      if (selectedPanel.value === null) return;
      if (
        isSheetHistoryState(window.history.state) ||
        isArticleHistoryState(window.history.state)
      ) {
        return;
      }
      selectedPanel.value = null;
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  return (
    <div class={`viewport-frame ${isMobilePreview ? 'is-mobile-preview' : ''}`} data-theme={theme}>
      <div
        class={`app-shell ${isMobilePreview ? 'is-mobile-preview' : ''} ${hasOpenSheet ? 'has-open-sheet' : ''}`}
      >
        <TopBar />
        <main class="map-viewport">
          <MapCanvas topology={topology} />
          <NoBorderBanner />
          {dataError.value && (
            <div class="status-card" role="alert">
              <EmptyState
                icon="alert"
                title={dataError.value}
                description="Проверьте подключение и повторите попытку"
                actionLabel="Повторить загрузку"
                onAction={() => {
                  dataError.value = null;
                  setReloadNonce((n) => n + 1);
                }}
              />
            </div>
          )}
        </main>

        {activeEvent && <EventSheet event={activeEvent} />}
        {activeStagePanel && <BorderSheet stage={activeStagePanel} />}
        {panel?.type === 'cluster' && <ClusterList eventIds={panel.eventIds} />}

        <TimelineBar />
        {readerEvent && <ArticleReader event={readerEvent} />}
      </div>
    </div>
  );
}
