import { useEffect, useRef } from 'preact/hooks';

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
  borderStagesInSelectedYear,
  eventsInSelectedYear,
  mobilePreview,
  selectedDayIndex,
  selectedYear,
  selectYear,
  timelineMode,
  yearSummaries,
} from '../state/store';

const YEAR_SPAN = MAX_YEAR - MIN_YEAR;

type YearPoint =
  | { kind: 'border'; dayIndex: number; id: string; title: string }
  | { kind: 'event'; dayIndex: number; id: string; title: string };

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

export function TimelineBar() {
  const barRef = useRef<HTMLElement | null>(null);
  const dateInputRef = useRef<HTMLInputElement | null>(null);

  const day = selectedDayIndex.value;
  const year = selectedYear.value;
  const mode = timelineMode.value;
  const iso = dayIndexToIso(day);
  const ruDate = formatRuLong(day);
  const summaries = yearSummaries.value;
  const yearEvents = eventsInSelectedYear.value;
  const yearBorders = borderStagesInSelectedYear.value;

  const yearPoints: YearPoint[] = [
    ...yearBorders.map((st): YearPoint => ({
      kind: 'border',
      dayIndex: st.validFromIndex,
      id: st.stage_id,
      title: st.title,
    })),
    ...yearEvents.map((ev): YearPoint => ({
      kind: 'event',
      dayIndex: ev.startDayIndex,
      id: ev.id,
      title: ev.title,
    })),
  ].sort((a, b) => a.dayIndex - b.dayIndex);

  const activePointIdx = findClosestPointIndex(yearPoints, day);
  const activePoint = yearPoints[activePointIdx] ?? null;

  const yearProgressPct = ((year - MIN_YEAR) / YEAR_SPAN) * 100;
  const pointProgressPct =
    yearPoints.length > 1 ? (activePointIdx / (yearPoints.length - 1)) * 100 : 50;
  const isBorderYear = yearBorders.length > 0;
  const isPointBorder = activePoint?.kind === 'border';

  const isMobilePreview = mobilePreview.value;

  useEffect(() => {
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
  }, [mode, yearPoints.length, isMobilePreview]);

  const handleYearSliderInput = (e: Event): void => {
    const val = Number((e.currentTarget as HTMLInputElement).value);
    if (Number.isInteger(val) && val >= MIN_YEAR && val <= MAX_YEAR) {
      selectYear(val);
    }
  };

  const selectYearPoint = (pt: YearPoint): void => {
    selectedDayIndex.value = pt.dayIndex;
  };

  const handleEventSliderInput = (e: Event): void => {
    const idx = Number((e.currentTarget as HTMLInputElement).value);
    const pt = yearPoints[idx];
    if (pt) {
      selectYearPoint(pt);
    }
  };

  const handleNativeDateChange = (e: Event): void => {
    const parsed = isoToDayIndex((e.currentTarget as HTMLInputElement).value);
    if (parsed !== null) {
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

  return (
    <footer ref={barRef} class="timeline-bar" aria-label="Временная шкала 1919–1939">
      <div class="timeline-top">
        <div class="date-wrap">
          <button
            type="button"
            class="date-picker-trigger"
            onClick={handleDateButtonClick}
            aria-label={`Выбранная дата: ${ruDate}. Нажмите для выбора дня`}
          >
            <span class="date-main">{ruDate}</span>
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
            Годы 1919–1939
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
            <span class="mode-count">{yearEvents.length}</span>
          </button>
        </div>
      </div>

      {mode === 'years' ? (
        <div class="ruler-section">
          <div class="ruler-stage">
            <div class="ruler-rail" aria-hidden="true">
              <div class="ruler-fill" style={{ width: `${yearProgressPct}%` }} />
            </div>

            <div class="ruler-nodes" aria-hidden="true">
              {summaries.map((item) => {
                const pct = ((item.year - MIN_YEAR) / YEAR_SPAN) * 100;
                const hasBorders = item.borderStages.length > 0;
                const isSelected = item.year === year;
                return (
                  <span
                    key={item.year}
                    class={`ruler-node ${hasBorders ? 'is-border' : 'is-regular'} ${isSelected ? 'is-selected' : ''}`}
                    style={{ left: `${pct}%` }}
                  />
                );
              })}
            </div>

            <input
              type="range"
              class={`ruler-slider ${isBorderYear ? 'is-on-border' : ''}`}
              min={MIN_YEAR}
              max={MAX_YEAR}
              step={1}
              value={year}
              onInput={handleYearSliderInput}
              aria-label="Выбор года с 1919 по 1939"
              aria-valuetext={`${year} год`}
            />
          </div>

          <div class="ruler-labels" aria-label="Годы 1919–1939">
            {summaries.map((item) => {
              const pct = ((item.year - MIN_YEAR) / YEAR_SPAN) * 100;
              const hasBorders = item.borderStages.length > 0;
              const isSelected = item.year === year;
              const showOnNarrow = isSelected || hasBorders || item.year % 2 === 1;
              return (
                <button
                  key={item.year}
                  type="button"
                  class={`ruler-year-btn ${hasBorders ? 'is-border' : ''} ${isSelected ? 'is-selected' : ''} ${showOnNarrow ? 'show-narrow' : ''}`}
                  style={{ left: `${pct}%` }}
                  aria-label={`${item.year} год: событий ${item.eventCount}${hasBorders ? ', смена границ' : ''}`}
                  onClick={() => selectYear(item.year)}
                >
                  {String(item.year).slice(2)}
                </button>
              );
            })}
          </div>
        </div>
      ) : yearPoints.length === 0 ? (
        <div class="ruler-section">
          <p class="year-empty-note">В {year} г. нет событий по активным категориям</p>
        </div>
      ) : (
        <div class="ruler-section">
          <div class="ruler-stage">
            <div class="ruler-rail" aria-hidden="true">
              <div class="ruler-fill" style={{ width: `${pointProgressPct}%` }} />
            </div>

            <div class="ruler-nodes" aria-hidden="true">
              {yearPoints.map((pt, idx) => {
                const pct = yearPoints.length > 1 ? (idx / (yearPoints.length - 1)) * 100 : 50;
                const isSelected = idx === activePointIdx;
                return (
                  <span
                    key={`${pt.kind}-${pt.id}`}
                    class={`ruler-node ${pt.kind === 'border' ? 'is-border' : 'is-event-lg'} ${isSelected ? 'is-selected' : ''}`}
                    style={{ left: `${pct}%` }}
                  />
                );
              })}
            </div>

            <input
              type="range"
              class={`ruler-slider ${isPointBorder ? 'is-on-border' : ''}`}
              min={0}
              max={Math.max(0, yearPoints.length - 1)}
              step={1}
              value={activePointIdx}
              disabled={yearPoints.length <= 1}
              onInput={handleEventSliderInput}
              aria-label={`Выбор события ${year} года`}
              aria-valuetext={
                activePoint
                  ? `${formatRuShort(activePoint.dayIndex)} — ${activePoint.title}`
                  : ruDate
              }
            />
          </div>

          <div class="ruler-labels" aria-label={`Даты событий ${year} года`}>
            {yearPoints.map((pt, idx) => {
              const pct = yearPoints.length > 1 ? (idx / (yearPoints.length - 1)) * 100 : 50;
              const isSelected = idx === activePointIdx;
              const dense = yearPoints.length > 6;
              const showOnNarrow =
                !dense ||
                isSelected ||
                pt.kind === 'border' ||
                idx === 0 ||
                idx === yearPoints.length - 1;
              return (
                <button
                  key={`${pt.kind}-${pt.id}`}
                  type="button"
                  class={`ruler-year-btn ${pt.kind === 'border' ? 'is-border' : ''} ${isSelected ? 'is-selected' : ''} ${showOnNarrow ? 'show-narrow' : ''}`}
                  style={{ left: `${pct}%` }}
                  aria-label={`${formatRuShort(pt.dayIndex)} — ${pt.title}`}
                  onClick={() => selectYearPoint(pt)}
                >
                  {formatRuShort(pt.dayIndex)}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </footer>
  );
}
