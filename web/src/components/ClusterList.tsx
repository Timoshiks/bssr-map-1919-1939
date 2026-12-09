import { formatRuLong } from '../state/dateIndex';
import { eventsById, selectedPanel } from '../state/store';
import type { RuntimeEvent } from '../state/types';
import { CategoryBadge } from './CategoryBadge';

interface ClusterListProps {
  eventIds: readonly string[];
}

export function ClusterList({ eventIds }: ClusterListProps) {
  const lookup = eventsById.value;
  const items: RuntimeEvent[] = [];
  for (const id of eventIds) {
    const ev = lookup.get(id);
    if (ev) items.push(ev);
  }
  items.sort((a, b) => a.startDayIndex - b.startDayIndex);

  return (
    <section
      class="bottom-sheet"
      role="region"
      aria-label={`События в одной точке (${items.length})`}
    >
      <div class="sheet-header">
        <div class="sheet-handle" aria-hidden="true" />
        <div class="sheet-top-row">
          <span class="border-badge tabular">События в этом месте ({items.length})</span>
          <button
            type="button"
            class="sheet-close-btn"
            aria-label="Закрыть список событий"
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
      </div>

      <div class="sheet-scroll">
        <ul class="cluster-list">
          {items.map((ev) => (
            <li key={ev.id}>
              <button
                type="button"
                class="cluster-item-btn"
                onClick={() => {
                  selectedPanel.value = { type: 'event', eventId: ev.id };
                }}
              >
                <div class="cluster-item-meta">
                  <CategoryBadge category={ev.category} compact />
                  <span class="cluster-item-date">{formatRuLong(ev.startDayIndex)}</span>
                </div>
                <span class="cluster-item-title">{ev.title}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
