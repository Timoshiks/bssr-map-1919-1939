import { useState } from 'preact/hooks';

import { formatRuLong } from '../state/dateIndex';
import { activeBorderStage, dataLoaded, selectedPanel } from '../state/store';

export function NoBorderBanner() {
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);

  if (!dataLoaded.value) return null;
  const stage = activeBorderStage.value;
  if (stage !== null && stage.geometry_id !== null) return null;

  const stageKey = stage?.stage_id ?? '__no_border__';
  if (dismissedKey === stageKey) return null;

  const reason =
    stage?.no_border_reason ??
    'На выбранную дату в хронологии проекта нет отдельного полигона границы БССР.';

  return (
    <div class="no-border-banner" role="status" aria-live="polite">
      <div class="no-border-head">
        <span class="no-border-icon" aria-hidden="true">
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M4 7V5a1 1 0 0 1 1-1h2M17 4h2a1 1 0 0 1 1 1v2M20 17v2a1 1 0 0 1-1 1h-2M7 20H5a1 1 0 0 1-1-1v-2M9 12h6" />
          </svg>
        </span>

        <div class="no-border-copy">
          <strong class="no-border-title">
            {stage ? stage.title : 'Граница БССР не показана'}
          </strong>
          {stage && (
            <span class="no-border-period tabular">
              {formatRuLong(stage.validFromIndex)} — {formatRuLong(stage.validToIndex)}
            </span>
          )}
        </div>

        <button
          type="button"
          class="icon-btn-sm"
          aria-label="Скрыть уведомление о границе"
          onClick={() => setDismissedKey(stageKey)}
        >
          <svg
            width="15"
            height="15"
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

      <p class="no-border-desc">{reason}</p>

      {stage && (
        <button
          type="button"
          class="banner-more-btn"
          onClick={() => {
            selectedPanel.value = { type: 'border', stageId: stage.stage_id };
          }}
        >
          Подробнее
        </button>
      )}
    </div>
  );
}
