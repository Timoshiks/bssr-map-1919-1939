import { formatRuLong } from '../state/dateIndex';
import { readerEventId, selectedPanel } from '../state/store';
import type { RuntimeEvent } from '../state/types';
import { CategoryBadge } from './CategoryBadge';

interface EventSheetProps {
  event: RuntimeEvent;
}

export function EventSheet({ event }: EventSheetProps) {
  const startLabel = formatRuLong(event.startDayIndex);
  const dateDisplay =
    event.endDayIndex !== undefined
      ? `${startLabel} — ${formatRuLong(event.endDayIndex)}`
      : startLabel;

  return (
    <section class="bottom-sheet" role="region" aria-label={`Карточка события: ${event.title}`}>
      <div class="sheet-top-row">
        <CategoryBadge category={event.category} />
        <button
          type="button"
          class="sheet-close-btn"
          aria-label="Закрыть карточку события"
          onClick={() => {
            selectedPanel.value = null;
          }}
        >
          ✕
        </button>
      </div>

      <h2 class="sheet-title">{event.title}</h2>

      <dl class="sheet-meta">
        <div class="sheet-meta-row">
          <dt>Дата:</dt>
          <dd>
            <span>{dateDisplay}</span>
            {event.date_approximate && <span class="approx-pill">приблизительно</span>}
          </dd>
        </div>
        <div class="sheet-meta-row">
          <dt>Место:</dt>
          <dd>
            <span>
              {event.location_name} ({event.region_historical})
            </span>
            {event.location_approximate && <span class="approx-pill">приблизительно</span>}
          </dd>
        </div>
      </dl>

      {event.primary_image && (
        <div class="sheet-thumb-wrap">
          <img
            src={`./${event.primary_image}`}
            alt={event.title}
            class="sheet-thumb"
            loading="lazy"
            decoding="async"
          />
        </div>
      )}

      <p class="sheet-description">{event.description}</p>

      <div class="sheet-source">
        <span>Источник: </span>
        <a href={event.source_url} target="_blank" rel="noopener noreferrer">
          {event.source_title}
        </a>
      </div>

      <div class="sheet-actions">
        <button
          type="button"
          class="primary-btn"
          onClick={() => {
            readerEventId.value = event.id;
          }}
        >
          Читать полную статью ({event.images_count} фото)
        </button>
      </div>
    </section>
  );
}
