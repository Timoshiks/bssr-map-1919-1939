import { useEffect, useMemo, useRef, useState } from 'preact/hooks';

import {
  dayIndexToIso,
  formatRuLong,
  formatRuShort,
  isoToDayIndex,
  MAX_YEAR,
  MIN_YEAR,
  RANGE_END_ISO,
  RANGE_START_ISO,
} from '../state/dateIndex';
import {
  activeCategories,
  borderStagesInSelectedYear,
  eventsInSelectedYear,
  mobilePreview,
  nextKeyDate,
  prevKeyDate,
  selectedDayIndex,
  selectedPanel,
  selectedYear,
  selectYear,
  setAllCategories,
  timelineMode,
  yearSummaries,
} from '../state/store';
import { isStoryPlaying, stopStory, STORY_MILESTONES, storyStepIndex } from '../state/story';
import { ALL_CATEGORY_IDS } from '../state/types';
import {
  buildMinorTicks,
  clamp,
  computeDesktopStepPx,
  computeMinimalVerticalScroll,
  computeVerticalTapeLayout,
  DESKTOP_MAX_EVENT_STEP_PX,
  DESKTOP_MAX_YEAR_STEP_PX,
  DESKTOP_MIN_EVENT_STEP_PX,
  DESKTOP_MIN_YEAR_STEP_PX,
  EVENT_STEP_PX,
  indexToTapeOffset,
  maxEventsTapeOffset,
  maxYearsTapeOffset,
  tapeOffsetToIndex,
  tapeOffsetToYear,
  YEAR_STEP_PX,
  yearToTapeOffset,
} from '../state/vernier';
import { EmptyState } from './EmptyState';

const STORY_STEP_MS = 2600;
const WHEEL_STEP_THRESHOLD = 36;
const DRAG_CLICK_THRESHOLD_PX = 5;

type YearPoint =
  | { kind: 'border'; dayIndex: number; id: string; title: string }
  | { kind: 'event'; dayIndex: number; id: string; title: string };

interface DragState {
  pointerId: number;
  startCoord: number;
  startOffsetPx: number;
  movedPx: number;
  mode: 'years' | 'year_events';
  vertical: boolean;
  stepPx: number;
}

function findClosestPointIndex(points: readonly YearPoint[], dayIndex: number): number {
  if (points.length === 0) return 0;
  let bestIdx = 0;
  let bestDiff = Infinity;
  for (let i = 0; i < points.length; i += 1) {
    const pt = points[i];
    if (!pt) continue;
    const diff = Math.abs(pt.dayIndex - dayIndex);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function readIsDesktopViewport(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
  return window.matchMedia('(min-width: 768px)').matches;
}

export function TimelineBar() {
  const barRef = useRef<HTMLElement | null>(null);
  const dateInputRef = useRef<HTMLInputElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const wheelAccumRef = useRef<number>(0);
  const verticalScrollRef = useRef<number>(0);

  const [isDragging, setIsDragging] = useState(false);
  const [dragOffsetPx, setDragOffsetPx] = useState(0);
  const [isWideViewport, setIsWideViewport] = useState<boolean>(readIsDesktopViewport);
  const [verticalViewportHeight, setVerticalViewportHeight] = useState<number>(800);
  const [hoveredYear, setHoveredYear] = useState<{ year: number; topPx: number } | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = (): void => setIsWideViewport(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const day = selectedDayIndex.value;
  const year = selectedYear.value;
  const mode = timelineMode.value;
  const iso = dayIndexToIso(day);
  const ruDate = formatRuLong(day);
  const summaries = yearSummaries.value;
  const yearEvents = eventsInSelectedYear.value;
  const yearBorders = borderStagesInSelectedYear.value;
  const prevKey = prevKeyDate.value;
  const nextKey = nextKeyDate.value;
  const enabledCatsCount = activeCategories.value.size;

  // Deduplicate by calendar dayIndex so same-day border + event never creates a duplicate node
  const byDay = new Map<number, YearPoint>();
  for (const st of yearBorders) {
    byDay.set(st.validFromIndex, {
      kind: 'border',
      dayIndex: st.validFromIndex,
      id: st.stage_id,
      title: st.title,
    });
  }
  for (const ev of yearEvents) {
    if (!byDay.has(ev.startDayIndex)) {
      byDay.set(ev.startDayIndex, {
        kind: 'event',
        dayIndex: ev.startDayIndex,
        id: ev.id,
        title: ev.title,
      });
    }
  }
  const yearPoints: YearPoint[] = Array.from(byDay.values()).sort(
    (a, b) => a.dayIndex - b.dayIndex,
  );

  const activePointIdx = findClosestPointIndex(yearPoints, day);
  const activePoint = yearPoints[activePointIdx] ?? null;

  const isMobilePreview = mobilePreview.value;
  const isDesktopSidebar = isWideViewport && !isMobilePreview;

  const desktopYearStepPx = computeDesktopStepPx(
    summaries.length,
    verticalViewportHeight,
    DESKTOP_MIN_YEAR_STEP_PX,
    DESKTOP_MAX_YEAR_STEP_PX,
    28,
  );
  const desktopEventStepPx = computeDesktopStepPx(
    yearPoints.length,
    verticalViewportHeight,
    DESKTOP_MIN_EVENT_STEP_PX,
    DESKTOP_MAX_EVENT_STEP_PX,
    28,
  );
  const activeYearStepPx = isDesktopSidebar ? desktopYearStepPx : YEAR_STEP_PX;
  const activeEventStepPx = isDesktopSidebar ? desktopEventStepPx : EVENT_STEP_PX;
  const activeStepPx = mode === 'years' ? activeYearStepPx : activeEventStepPx;

  const yearsMinorTicks = useMemo(
    () => buildMinorTicks(summaries.length, activeYearStepPx, isDesktopSidebar ? 3 : 4),
    [summaries.length, activeYearStepPx, isDesktopSidebar],
  );
  const eventsMinorTicks = useMemo(
    () => buildMinorTicks(yearPoints.length, activeEventStepPx, 5),
    [yearPoints.length, activeEventStepPx],
  );

  const canonicalOffsetPx =
    mode === 'years'
      ? yearToTapeOffset(year, activeYearStepPx)
      : indexToTapeOffset(activePointIdx, yearPoints.length, activeEventStepPx);
  const activeOffsetPx = isDragging ? dragOffsetPx : canonicalOffsetPx;

  const verticalTotalSpanPx =
    mode === 'years'
      ? maxYearsTapeOffset(activeYearStepPx)
      : maxEventsTapeOffset(yearPoints.length, activeEventStepPx);
  const nextVerticalScrollPx = computeMinimalVerticalScroll(
    verticalScrollRef.current,
    verticalViewportHeight,
    verticalTotalSpanPx,
    activeOffsetPx,
    28,
  );
  verticalScrollRef.current = nextVerticalScrollPx;
  const verticalLayout = computeVerticalTapeLayout(
    verticalViewportHeight,
    verticalTotalSpanPx,
    activeOffsetPx,
    nextVerticalScrollPx,
    28,
  );
  const playing = isStoryPlaying.value;
  const currentStoryStep = storyStepIndex.value;
  const activeMilestone = playing ? (STORY_MILESTONES[currentStoryStep] ?? null) : null;

  useEffect(() => {
    if (!playing) return;
    const ms = STORY_MILESTONES[currentStoryStep];
    if (ms) {
      timelineMode.value = 'years';
      selectedDayIndex.value = ms.dayIndex;
    }
    const timer = setTimeout(() => {
      if (currentStoryStep + 1 < STORY_MILESTONES.length) {
        storyStepIndex.value = currentStoryStep + 1;
      } else {
        isStoryPlaying.value = false;
      }
    }, STORY_STEP_MS);
    return () => clearTimeout(timer);
  }, [playing, currentStoryStep]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      if (e.code === 'Space' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        if (isStoryPlaying.value) {
          stopStory();
        } else {
          selectedPanel.value = null;
          storyStepIndex.value = 0;
          isStoryPlaying.value = true;
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (isDesktopSidebar) {
      document.documentElement.style.setProperty('--timeline-height', '0px');
      return;
    }
    const el = barRef.current;
    if (!el) return;
    const syncHeight = (): void => {
      document.documentElement.style.setProperty('--timeline-height', `${el.offsetHeight}px`);
    };
    syncHeight();
    if (typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver(syncHeight);
    obs.observe(el);
    return () => obs.disconnect();
  }, [isDesktopSidebar, mode, yearPoints.length, isMobilePreview, activePoint?.id]);

  // Track vertical ruler viewport height on desktop so tape clamps cleanly to top/bottom edges
  useEffect(() => {
    if (!isDesktopSidebar) return;
    const el = viewportRef.current;
    if (!el) return;
    const syncViewportHeight = (): void => {
      if (el.clientHeight > 0) {
        setVerticalViewportHeight(el.clientHeight);
      }
    };
    syncViewportHeight();
    if (typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver(syncViewportHeight);
    obs.observe(el);
    return () => obs.disconnect();
  }, [isDesktopSidebar, mode, yearPoints.length]);

  // Cancel active drag cleanly on mode or orientation switch
  useEffect(() => {
    dragRef.current = null;
    wheelAccumRef.current = 0;
    setIsDragging(false);
  }, [mode, isDesktopSidebar]);

  const toggleStoryPlay = (): void => {
    if (isStoryPlaying.value) {
      stopStory();
      return;
    }
    selectedPanel.value = null;
    storyStepIndex.value = 0;
    isStoryPlaying.value = true;
  };

  const selectYearPoint = (pt: YearPoint): void => {
    stopStory();
    selectedDayIndex.value = pt.dayIndex;
  };

  const handleStepKeyDate = (targetDay: number | null): void => {
    if (targetDay === null) return;
    stopStory();
    selectedDayIndex.value = targetDay;
  };

  const handleNativeDateChange = (e: Event): void => {
    const parsed = isoToDayIndex((e.currentTarget as HTMLInputElement).value);
    if (parsed !== null) {
      stopStory();
      selectedDayIndex.value = parsed;
    }
  };

  const handleDateButtonClick = (): void => {
    const inp = dateInputRef.current;
    if (!inp) return;
    try {
      if (typeof inp.showPicker === 'function') {
        inp.showPicker();
        return;
      }
    } catch {
      // Fallback to focus/click below
    }
    inp.focus();
    inp.click();
  };

  const stepVernierBy = (delta: number): void => {
    stopStory();
    if (mode === 'years') {
      const next = clamp(year + delta, MIN_YEAR, MAX_YEAR);
      if (next !== year) {
        selectYear(next);
      }
      return;
    }
    if (yearPoints.length <= 1) return;
    const nextIdx = clamp(activePointIdx + delta, 0, yearPoints.length - 1);
    const pt = yearPoints[nextIdx];
    if (pt && nextIdx !== activePointIdx) {
      selectYearPoint(pt);
    }
  };

  const handleVernierKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      stepVernierBy(-1);
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      stepVernierBy(1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      stopStory();
      if (mode === 'years') {
        selectYear(MIN_YEAR);
      } else if (yearPoints[0]) {
        selectYearPoint(yearPoints[0]);
      }
    } else if (e.key === 'End') {
      e.preventDefault();
      stopStory();
      if (mode === 'years') {
        selectYear(MAX_YEAR);
      } else {
        const last = yearPoints[yearPoints.length - 1];
        if (last) selectYearPoint(last);
      }
    }
  };

  const handlePointerDown = (e: PointerEvent): void => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (mode === 'year_events' && yearPoints.length <= 1) return;

    stopStory();
    dragRef.current = {
      pointerId: e.pointerId,
      startCoord: isDesktopSidebar ? e.clientY : e.clientX,
      startOffsetPx: canonicalOffsetPx,
      movedPx: 0,
      mode,
      vertical: isDesktopSidebar,
      stepPx: activeStepPx,
    };
    setDragOffsetPx(canonicalOffsetPx);
    setIsDragging(true);
    viewportRef.current?.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: PointerEvent): void => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const delta = (drag.vertical ? e.clientY : e.clientX) - drag.startCoord;
    drag.movedPx = Math.max(drag.movedPx, Math.abs(delta));

    const maxPx =
      drag.mode === 'years'
        ? maxYearsTapeOffset(drag.stepPx)
        : maxEventsTapeOffset(yearPoints.length, drag.stepPx);
    const nextOffset = clamp(
      drag.vertical ? drag.startOffsetPx + delta : drag.startOffsetPx - delta,
      0,
      maxPx,
    );
    setDragOffsetPx(nextOffset);

    if (drag.mode === 'years') {
      const snappedYear = tapeOffsetToYear(nextOffset, drag.stepPx);
      if (snappedYear !== selectedYear.value) {
        selectYear(snappedYear);
      }
    } else {
      const snappedIdx = tapeOffsetToIndex(nextOffset, yearPoints.length, drag.stepPx);
      const pt = yearPoints[snappedIdx];
      if (pt && pt.dayIndex !== selectedDayIndex.value) {
        selectedDayIndex.value = pt.dayIndex;
      }
    }
  };

  const finishDrag = (e: PointerEvent): void => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;
    if (viewportRef.current?.hasPointerCapture(e.pointerId)) {
      viewportRef.current.releasePointerCapture(e.pointerId);
    }

    if (drag.movedPx < DRAG_CLICK_THRESHOLD_PX) {
      const elAtPoint = document.elementFromPoint(e.clientX, e.clientY);
      const yearTarget = elAtPoint?.closest<HTMLElement>('[data-year]');
      if (yearTarget && drag.mode === 'years') {
        const clickedYear = Number(yearTarget.dataset.year);
        if (Number.isInteger(clickedYear)) {
          selectYear(clickedYear);
        }
      }
      const pointTarget = elAtPoint?.closest<HTMLElement>('[data-point-idx]');
      if (pointTarget && drag.mode === 'year_events') {
        const idx = Number(pointTarget.dataset.pointIdx);
        const pt = yearPoints[idx];
        if (pt) {
          selectYearPoint(pt);
        }
      }
    }

    setIsDragging(false);
  };

  const handleWheel = (e: WheelEvent): void => {
    const dominant = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    if (dominant === 0) return;
    e.preventDefault();
    wheelAccumRef.current += dominant;
    if (Math.abs(wheelAccumRef.current) >= WHEEL_STEP_THRESHOLD) {
      const dir = wheelAccumRef.current > 0 ? 1 : -1;
      wheelAccumRef.current = 0;
      stepVernierBy(dir);
    }
  };

  const nearestFallbackDay = nextKey ?? prevKey;
  const showFilterEmpty =
    mode === 'year_events' && (yearPoints.length === 0 || yearEvents.length === 0);

  const emptyStateNode = (
    <EmptyState
      compact={!isDesktopSidebar}
      icon="filter"
      title={
        enabledCatsCount === 0
          ? 'Все категории скрыты в фильтре'
          : enabledCatsCount < ALL_CATEGORY_IDS.length
            ? `В ${year} году нет событий в выбранных категориях`
            : `В ${year} году нет отмеченных событий`
      }
      actionLabel={
        enabledCatsCount < ALL_CATEGORY_IDS.length
          ? 'Показать все категории'
          : nearestFallbackDay !== null
            ? 'К ближайшей дате'
            : undefined
      }
      onAction={
        enabledCatsCount < ALL_CATEGORY_IDS.length
          ? () => setAllCategories(true)
          : nearestFallbackDay !== null
            ? () => handleStepKeyDate(nearestFallbackDay)
            : undefined
      }
    />
  );

  return (
    <>
      {activeMilestone && (
        <div
          key={activeMilestone.iso}
          class="story-caption"
          role="status"
          aria-live="polite"
          aria-label="Воспроизведение истории границ"
        >
          <div class="story-caption-head">
            <span class="story-caption-step tabular">
              {currentStoryStep + 1} / {STORY_MILESTONES.length}
            </span>
            <strong class="story-caption-title">{activeMilestone.title}</strong>
            <button
              type="button"
              class="icon-btn-sm"
              aria-label="Остановить показ истории"
              onClick={stopStory}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.75"
                stroke-linecap="round"
                aria-hidden="true"
              >
                <path d="M18 6L6 18M6 6l12 12" />
              </svg>
            </button>
          </div>
          <p class="story-caption-sub">{activeMilestone.subtitle}</p>
          <div class="story-progress-track" aria-hidden="true">
            <div class="story-progress-fill" />
          </div>
        </div>
      )}

      {isDesktopSidebar ? (
        <aside class="timeline-sidebar" aria-label="Временная лента 1918–1939">
          {/* Protruding green notched ribbon mode tabs (exact assets from site.zip Group 64–68) */}
          <div class="ribbon-mode-tabs" role="tablist" aria-label="Режим временной ленты">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'years'}
              class={`ribbon-tab ribbon-img-tab ${mode === 'years' ? 'is-active' : ''}`}
              onClick={() => {
                timelineMode.value = 'years';
              }}
              aria-label="Годы 1918–1939"
              title="Годы 1918–1939"
            >
              <img
                src="./flags/tab-years-icon.webp"
                alt=""
                class="ribbon-tab-img ribbon-tab-img-icon"
                aria-hidden="true"
              />
              <img
                src="./flags/tab-years-open.webp"
                alt=""
                class="ribbon-tab-img ribbon-tab-img-open"
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={mode === 'year_events'}
              class={`ribbon-tab ribbon-img-tab ${mode === 'year_events' ? 'is-active' : ''}`}
              onClick={() => {
                timelineMode.value = 'year_events';
              }}
              aria-label={`События ${year} года`}
              title={`События ${year} года`}
            >
              <img
                src="./flags/tab-events-icon.webp"
                alt=""
                class="ribbon-tab-img ribbon-tab-img-icon"
                aria-hidden="true"
              />
              <img
                src="./flags/tab-events-open.webp"
                alt=""
                class="ribbon-tab-img ribbon-tab-img-open"
                aria-hidden="true"
              />
            </button>
          </div>

          {mode === 'years' &&
            hoveredYear !== null &&
            (() => {
              const hoveredSummary = summaries.find((s) => s.year === hoveredYear.year);
              const stages = hoveredSummary?.borderStages ?? [];
              if (stages.length === 0) return null;
              return (
                <div
                  class="v-border-tooltip"
                  style={{ top: `${hoveredYear.topPx}px` }}
                  role="status"
                  aria-live="polite"
                >
                  <div class="v-border-tooltip-head">
                    <span class="v-border-tooltip-badge">Смена границ</span>
                    <span class="v-border-tooltip-year tabular">{hoveredYear.year}</span>
                  </div>
                  <ul class="v-border-tooltip-list">
                    {stages.map((st) => (
                      <li key={st.stage_id} class="v-border-tooltip-item">
                        <span class="v-border-tooltip-date tabular">
                          {formatRuShort(st.validFromIndex)}
                        </span>
                        <span class="v-border-tooltip-title">{st.title}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })()}

          <img
            src="./flags/flower-top.webp"
            alt=""
            class="sidebar-flower sidebar-flower-top"
            aria-hidden="true"
          />
          <img
            src="./flags/flower-bottom.webp"
            alt=""
            class="sidebar-flower sidebar-flower-bottom"
            aria-hidden="true"
          />

          <div class="sidebar-frame">
            {/* Left column: white bordered upright-stacked vertical date box (left of the ruler line) */}
            <div class="sidebar-date-col">
              <button
                type="button"
                class="sidebar-vertical-date-btn"
                onClick={handleDateButtonClick}
                aria-label={`Выбранная дата: ${ruDate}. Нажмите для точного выбора дня`}
                title="Нажмите для точного выбора дня"
              >
                <span class="sidebar-vertical-date-text tabular">
                  {ruDate.split(' ').map((word, wIdx) => {
                    const slotClass =
                      wIdx === 0
                        ? 'vdate-slot-day'
                        : wIdx === 1
                          ? 'vdate-slot-month'
                          : 'vdate-slot-year';
                    return (
                      <span key={slotClass} class={`vdate-word ${slotClass}`}>
                        {Array.from(word).map((ch, cIdx) => (
                          <span key={`${wIdx}-${cIdx}`} class="vdate-char">
                            {ch}
                          </span>
                        ))}
                      </span>
                    );
                  })}
                </span>
              </button>
              <input
                ref={dateInputRef}
                type="date"
                class="sr-date-input"
                min={RANGE_START_ISO}
                max={RANGE_END_ISO}
                value={iso}
                onChange={handleNativeDateChange}
                aria-label="Точный выбор даты (ГГГГ-ММ-ДД)"
              />
            </div>

            {/* Right column: gray ruler strip with ticks + dates */}
            <div class="sidebar-ruler-col">
              {showFilterEmpty ? (
                <div class="sidebar-empty-wrap">{emptyStateNode}</div>
              ) : (
                <div
                  ref={viewportRef}
                  class={`v-vernier-viewport ${isDragging ? 'is-dragging' : ''} ${mode === 'year_events' && yearPoints.length <= 1 ? 'is-static' : ''}`}
                  role="slider"
                  tabIndex={0}
                  aria-orientation="vertical"
                  aria-label={
                    mode === 'years'
                      ? 'Вертикальная временная лента годов 1918–1939'
                      : `Вертикальная временная лента событий ${year} года`
                  }
                  aria-valuemin={mode === 'years' ? MIN_YEAR : 0}
                  aria-valuemax={mode === 'years' ? MAX_YEAR : Math.max(0, yearPoints.length - 1)}
                  aria-valuenow={mode === 'years' ? year : activePointIdx}
                  aria-valuetext={
                    mode === 'years'
                      ? `${year} год`
                      : activePoint
                        ? `${formatRuShort(activePoint.dayIndex)} — ${activePoint.title}`
                        : ruDate
                  }
                  onKeyDown={handleVernierKeyDown}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={finishDrag}
                  onPointerCancel={finishDrag}
                  onWheel={handleWheel}
                  onMouseLeave={() => setHoveredYear(null)}
                >
                  <div
                    class={`v-vernier-needle ${isDragging ? 'is-dragging' : ''}`}
                    style={{
                      transform: `translate3d(0, ${verticalLayout.needleTopPx}px, 0) translateY(-50%)`,
                    }}
                    aria-hidden="true"
                  >
                    <span class="v-vernier-needle-dot" />
                    <span class="v-vernier-needle-stem" />
                  </div>

                  <div
                    class={`v-vernier-tape ${isDragging ? 'is-dragging' : ''}`}
                    style={{ transform: `translate3d(0, ${verticalLayout.tapeTopPx}px, 0)` }}
                  >
                    {(mode === 'years' ? yearsMinorTicks : eventsMinorTicks).map((tick) => (
                      <span
                        key={tick.key}
                        class="v-vernier-tick-minor"
                        style={{ top: `${tick.offsetPx}px` }}
                        aria-hidden="true"
                      />
                    ))}

                    {mode === 'years'
                      ? summaries.map((item, idx) => {
                          const hasBorders = item.borderStages.length > 0;
                          const isSelected = item.year === year;
                          const isHovered = hoveredYear?.year === item.year;
                          const topPx = idx * activeYearStepPx;
                          const borderHint = hasBorders
                            ? item.borderStages.map((s) => s.title).join(' / ')
                            : undefined;
                          const handleHoverStart = (e: Event): void => {
                            const target = e.currentTarget as HTMLElement | null;
                            if (!target) return;
                            const rect = target.getBoundingClientRect();
                            const winH = typeof window !== 'undefined' ? window.innerHeight : 800;
                            const centerY = Math.max(
                              84,
                              Math.min(winH - 84, Math.round(rect.top + rect.height / 2)),
                            );
                            setHoveredYear({ year: item.year, topPx: centerY });
                          };
                          return (
                            <button
                              key={item.year}
                              type="button"
                              data-year={item.year}
                              class={`v-vernier-row ${hasBorders ? 'is-border' : ''} ${isSelected ? 'is-selected' : ''} ${isHovered ? 'is-hovered' : ''}`}
                              style={{ top: `${topPx}px` }}
                              aria-label={`${item.year} год: событий ${item.eventCount}${hasBorders ? `, смена границ: ${borderHint}` : ''}`}
                              onMouseEnter={handleHoverStart}
                              onFocus={handleHoverStart}
                              onMouseLeave={() =>
                                setHoveredYear((cur) => (cur?.year === item.year ? null : cur))
                              }
                              onBlur={() =>
                                setHoveredYear((cur) => (cur?.year === item.year ? null : cur))
                              }
                              onClick={() => {
                                stopStory();
                                selectYear(item.year);
                              }}
                            >
                              <span class="v-vernier-mark" aria-hidden="true" />
                              <span class="v-vernier-label tabular">{item.year}</span>
                            </button>
                          );
                        })
                      : yearPoints.map((pt, idx) => {
                          const isSelected = idx === activePointIdx;
                          const topPx = idx * activeEventStepPx;
                          return (
                            <button
                              key={`${pt.kind}-${pt.id}`}
                              type="button"
                              data-point-idx={idx}
                              class={`v-vernier-row ${pt.kind === 'border' ? 'is-border' : ''} ${isSelected ? 'is-selected' : ''}`}
                              style={{ top: `${topPx}px` }}
                              aria-label={`${formatRuShort(pt.dayIndex)} — ${pt.title}`}
                              onClick={() => selectYearPoint(pt)}
                            >
                              <span class="v-vernier-mark" aria-hidden="true" />
                              <span class="v-vernier-label tabular">
                                {formatRuShort(pt.dayIndex)}
                              </span>
                            </button>
                          );
                        })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </aside>
      ) : (
        <footer ref={barRef} class="timeline-bar" aria-label="Временная шкала 1918–1939">
          <div class="timeline-top">
            <div class="date-row">
              <button
                type="button"
                class={`story-play-btn ${playing ? 'is-playing' : ''}`}
                onClick={toggleStoryPlay}
                aria-pressed={playing}
                aria-label={playing ? 'Пауза показа истории' : 'Проиграть историю границ 1918–1939'}
                title={playing ? 'Пауза (Пробел)' : 'Проиграть историю (Пробел)'}
              >
                {playing ? (
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <rect x="6" y="5" width="4" height="14" rx="1" />
                    <rect x="14" y="5" width="4" height="14" rx="1" />
                  </svg>
                ) : (
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <path d="M7 4.8v14.4a1 1 0 0 0 1.5.86l11.2-7.2a1 1 0 0 0 0-1.72L8.5 3.94A1 1 0 0 0 7 4.8Z" />
                  </svg>
                )}
              </button>

              <button
                type="button"
                class="key-step-btn"
                disabled={prevKey === null}
                onClick={() => handleStepKeyDate(prevKey)}
                aria-label="Предыдущая ключевая дата"
                title="Предыдущая ключевая дата"
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <path d="M15 18l-6-6 6-6" />
                </svg>
              </button>

              <div class="date-wrap">
                <button
                  type="button"
                  class="date-picker-trigger"
                  onClick={handleDateButtonClick}
                  aria-label={`Выбранная дата: ${ruDate}. Нажмите для точного выбора дня`}
                >
                  <span class="date-main tabular">{ruDate}</span>
                </button>
                <input
                  ref={dateInputRef}
                  type="date"
                  class="sr-date-input"
                  min={RANGE_START_ISO}
                  max={RANGE_END_ISO}
                  value={iso}
                  onChange={handleNativeDateChange}
                  aria-label="Точный выбор даты (ГГГГ-ММ-ДД)"
                />
              </div>

              <button
                type="button"
                class="key-step-btn"
                disabled={nextKey === null}
                onClick={() => handleStepKeyDate(nextKey)}
                aria-label="Следующая ключевая дата"
                title="Следующая ключевая дата"
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <path d="M9 18l6-6-6-6" />
                </svg>
              </button>
            </div>

            <div class="mode-switch" role="tablist" aria-label="Режим шкалы">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'years'}
                class={`mode-tab ${mode === 'years' ? 'is-active' : ''}`}
                onClick={() => {
                  timelineMode.value = 'years';
                }}
              >
                Годы 1918–1939
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'year_events'}
                class={`mode-tab ${mode === 'year_events' ? 'is-active' : ''}`}
                onClick={() => {
                  timelineMode.value = 'year_events';
                }}
              >
                <span>События {year}</span>
                <span class="mode-count tabular">{yearEvents.length}</span>
              </button>
            </div>
          </div>

          {mode === 'years' ? (
            <div class="vernier-wrap">
              <div
                ref={viewportRef}
                class={`vernier-viewport ${isDragging ? 'is-dragging' : ''}`}
                role="slider"
                tabIndex={0}
                aria-label="Механическая линейка годов 1918–1939"
                aria-valuemin={MIN_YEAR}
                aria-valuemax={MAX_YEAR}
                aria-valuenow={year}
                aria-valuetext={`${year} год`}
                onKeyDown={handleVernierKeyDown}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={finishDrag}
                onPointerCancel={finishDrag}
                onWheel={handleWheel}
              >
                <div class="vernier-needle" aria-hidden="true">
                  <span class="vernier-needle-stem" />
                  <span class="vernier-needle-dot" />
                </div>

                <div
                  class={`vernier-tape ${isDragging ? 'is-dragging' : ''}`}
                  style={{ transform: `translate3d(${-activeOffsetPx}px, 0, 0)` }}
                >
                  {yearsMinorTicks.map((tick) => (
                    <span
                      key={tick.key}
                      class="vernier-tick-minor"
                      style={{ left: `${tick.offsetPx}px` }}
                      aria-hidden="true"
                    />
                  ))}

                  {summaries.map((item, idx) => {
                    const hasBorders = item.borderStages.length > 0;
                    const isSelected = item.year === year;
                    const leftPx = idx * YEAR_STEP_PX;
                    const borderHint = hasBorders
                      ? item.borderStages.map((s) => s.title).join(' / ')
                      : undefined;
                    return (
                      <button
                        key={item.year}
                        type="button"
                        data-year={item.year}
                        class={`vernier-tick-btn ${hasBorders ? 'is-border' : ''} ${isSelected ? 'is-selected' : ''}`}
                        style={{ left: `${leftPx}px` }}
                        title={borderHint}
                        aria-label={`${item.year} год: событий ${item.eventCount}${hasBorders ? `, смена границ: ${borderHint}` : ''}`}
                        onMouseEnter={() => setHoveredYear({ year: item.year, topPx: 0 })}
                        onFocus={() => setHoveredYear({ year: item.year, topPx: 0 })}
                        onMouseLeave={() =>
                          setHoveredYear((cur) => (cur?.year === item.year ? null : cur))
                        }
                        onBlur={() =>
                          setHoveredYear((cur) => (cur?.year === item.year ? null : cur))
                        }
                        onClick={() => {
                          stopStory();
                          selectYear(item.year);
                        }}
                      >
                        <span class="vernier-tick-label tabular">
                          {hasBorders && <span class="vernier-border-dot" aria-hidden="true" />}
                          {item.year}
                        </span>
                        <span class="vernier-tick-mark" aria-hidden="true" />
                      </button>
                    );
                  })}
                </div>
              </div>

              {(() => {
                const previewYear = hoveredYear?.year ?? year;
                const previewSummary = summaries.find((s) => s.year === previewYear);
                const stages = previewSummary?.borderStages ?? [];
                if (stages.length === 0) return null;
                return (
                  <div class="vernier-border-readout" aria-live="polite">
                    <span class="vernier-caption-kind is-border tabular">
                      Границы {previewYear}
                    </span>
                    <div class="vernier-border-list">
                      {stages.map((st) => (
                        <button
                          key={st.stage_id}
                          type="button"
                          class="vernier-border-link"
                          onClick={() => {
                            stopStory();
                            selectedDayIndex.value = st.validFromIndex;
                            selectedPanel.value = { type: 'border', stageId: st.stage_id };
                          }}
                        >
                          <span class="vernier-border-date tabular">
                            {formatRuShort(st.validFromIndex)}
                          </span>
                          <span class="vernier-border-title">{st.title}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </div>
          ) : showFilterEmpty ? (
            <div class="vernier-empty-wrap">{emptyStateNode}</div>
          ) : (
            <div class="vernier-wrap">
              <div
                ref={viewportRef}
                class={`vernier-viewport ${isDragging ? 'is-dragging' : ''} ${yearPoints.length <= 1 ? 'is-static' : ''}`}
                role="slider"
                tabIndex={0}
                aria-label={`Механическая линейка событий ${year} года`}
                aria-valuemin={0}
                aria-valuemax={Math.max(0, yearPoints.length - 1)}
                aria-valuenow={activePointIdx}
                aria-valuetext={
                  activePoint
                    ? `${formatRuShort(activePoint.dayIndex)} — ${activePoint.title}`
                    : ruDate
                }
                onKeyDown={handleVernierKeyDown}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={finishDrag}
                onPointerCancel={finishDrag}
                onWheel={handleWheel}
              >
                <div class="vernier-needle" aria-hidden="true">
                  <span class="vernier-needle-stem" />
                  <span class="vernier-needle-dot" />
                </div>

                <div
                  class={`vernier-tape ${isDragging ? 'is-dragging' : ''}`}
                  style={{ transform: `translate3d(${-activeOffsetPx}px, 0, 0)` }}
                >
                  {eventsMinorTicks.map((tick) => (
                    <span
                      key={tick.key}
                      class="vernier-tick-minor"
                      style={{ left: `${tick.offsetPx}px` }}
                      aria-hidden="true"
                    />
                  ))}

                  {yearPoints.map((pt, idx) => {
                    const isSelected = idx === activePointIdx;
                    const leftPx = idx * EVENT_STEP_PX;
                    return (
                      <button
                        key={`${pt.kind}-${pt.id}`}
                        type="button"
                        data-point-idx={idx}
                        class={`vernier-tick-btn ${pt.kind === 'border' ? 'is-border' : ''} ${isSelected ? 'is-selected' : ''}`}
                        style={{ left: `${leftPx}px` }}
                        aria-label={`${formatRuShort(pt.dayIndex)} — ${pt.title}`}
                        onClick={() => selectYearPoint(pt)}
                      >
                        <span class="vernier-tick-label tabular">{formatRuShort(pt.dayIndex)}</span>
                        <span class="vernier-tick-mark" aria-hidden="true" />
                      </button>
                    );
                  })}
                </div>
              </div>

              {activePoint && (
                <div class="vernier-active-caption" title={activePoint.title}>
                  <span class="vernier-caption-kind">
                    {activePoint.kind === 'border' ? 'Граница' : 'Событие'}
                  </span>
                  <span class="vernier-caption-title">{activePoint.title}</span>
                </div>
              )}
            </div>
          )}
        </footer>
      )}
    </>
  );
}
