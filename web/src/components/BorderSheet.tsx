import { formatRuLong } from '../state/dateIndex';
import { selectedPanel } from '../state/store';
import type { RuntimeBorderStage } from '../state/types';

interface BorderSheetProps {
  stage: RuntimeBorderStage;
}

export function BorderSheet({ stage }: BorderSheetProps) {
  const period = `${formatRuLong(stage.validFromIndex)} — ${formatRuLong(stage.validToIndex)}`;
  const borderTypeLabel =
    stage.geometry_id === null
      ? 'Без контура БССР'
      : stage.line_style === 'dashed'
        ? 'Декларируемая / временная граница'
        : 'Закреплённая граница';

  return (
    <section class="bottom-sheet" role="region" aria-label={`Версия границы: ${stage.title}`}>
      <div class="sheet-header">
        <div class="sheet-handle" aria-hidden="true" />
        <div class="sheet-top-row">
          <span class="border-badge">{borderTypeLabel}</span>
          <button
            type="button"
            class="sheet-close-btn"
            aria-label="Закрыть карточку границы"
            onClick={() => {
              selectedPanel.value = null;
            }}
          >
            <svg
              width="16"
              height="16"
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

        <h2 class="sheet-title">{stage.title}</h2>
      </div>

      <div class="sheet-scroll">
        <dl class="sheet-meta sheet-meta--wide">
          <div class="sheet-meta-row">
            <dt>Период</dt>
            <dd>{period}</dd>
          </div>
          <div class="sheet-meta-row">
            <dt>Правовой акт</dt>
            <dd>{stage.legal_act}</dd>
          </div>
          {stage.area_km2 !== null && stage.area_km2 !== undefined && (
            <div class="sheet-meta-row">
              <dt>Площадь</dt>
              <dd>~{stage.area_km2.toLocaleString('ru-RU')} км²</dd>
            </div>
          )}
          {stage.population_est !== null && stage.population_est !== undefined && (
            <div class="sheet-meta-row">
              <dt>Население</dt>
              <dd>~{stage.population_est.toLocaleString('ru-RU')} чел.</dd>
            </div>
          )}
        </dl>

        <p class="sheet-description">{stage.description}</p>

        <div class="sheet-source">
          <strong class="sheet-source-label">Источники</strong>
          <ul class="source-list">
            {stage.sources.map((src) => (
              <li key={src.title}>
                {src.url ? (
                  <a href={src.url} target="_blank" rel="noopener noreferrer">
                    {src.title}
                  </a>
                ) : (
                  <span>{src.title}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
