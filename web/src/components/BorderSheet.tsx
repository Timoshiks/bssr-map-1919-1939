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
      ? 'Без отображения контура БССР'
      : stage.line_style === 'dashed'
        ? 'Пунктирная линия: декларируемая / временная граница'
        : 'Сплошная линия: закреплённая граница';

  return (
    <section class="bottom-sheet" role="region" aria-label={`Версия границы: ${stage.title}`}>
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
          ✕
        </button>
      </div>

      <h2 class="sheet-title">{stage.title}</h2>

      <dl class="sheet-meta">
        <div class="sheet-meta-row">
          <dt>Период действия:</dt>
          <dd>{period}</dd>
        </div>
        <div class="sheet-meta-row">
          <dt>Правовой акт:</dt>
          <dd>{stage.legal_act}</dd>
        </div>
        {stage.area_km2 !== null && stage.area_km2 !== undefined && (
          <div class="sheet-meta-row">
            <dt>Площадь:</dt>
            <dd>~{stage.area_km2.toLocaleString('ru-RU')} км²</dd>
          </div>
        )}
        {stage.population_est !== null && stage.population_est !== undefined && (
          <div class="sheet-meta-row">
            <dt>Население:</dt>
            <dd>~{stage.population_est.toLocaleString('ru-RU')} чел.</dd>
          </div>
        )}
      </dl>

      <p class="sheet-description">{stage.description}</p>

      <div class="sheet-source">
        <strong>Источники:</strong>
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
    </section>
  );
}
