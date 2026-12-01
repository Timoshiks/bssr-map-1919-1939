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
        <strong>
          {stage
            ? `${stage.title} (${formatRuLong(stage.validFromIndex)} — ${formatRuLong(stage.validToIndex)})`
            : 'Граница БССР не показана'}
        </strong>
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
            stroke-width="2"
            stroke-linecap="round"
            aria-hidden="true"
          >
            <path d="M18 6L6 18M6 6l12 12" />
          </svg>
        </button>
      </div>
      <div class="no-border-text">
        <p>{reason}</p>
      </div>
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
