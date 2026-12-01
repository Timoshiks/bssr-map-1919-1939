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
      <div class="sheet-top-row">
        <span class="border-badge">События в этом месте ({items.length})</span>
        <button
          type="button"
          class="sheet-close-btn"
          aria-label="Закрыть список событий"
          onClick={() => {
            selectedPanel.value = null;
          }}
        >
          ✕
        </button>
      </div>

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
    </section>
  );
}
