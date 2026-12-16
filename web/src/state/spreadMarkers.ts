import type { RuntimeEvent } from './types';

export interface PositionedEvent {
  event: RuntimeEvent;
  lon: number;
  lat: number;
}

const GROUP_THRESHOLD_DEG = 0.025;

/**
 * Spreads co-located (same-city) events into a compact circle around the city centroid
 * so every category icon and the highlighted main event remain directly visible
 * without numbered cluster badges.
 */
export function spreadCoLocatedEvents(
  events: readonly RuntimeEvent[],
  mainEventIds: ReadonlySet<string>,
): PositionedEvent[] {
  if (events.length === 0) return [];

  const groups: RuntimeEvent[][] = [];
  for (const ev of events) {
    let matched: RuntimeEvent[] | null = null;
    for (const g of groups) {
      const anchor = g[0]!;
      if (
        Math.abs(ev.lat - anchor.lat) <= GROUP_THRESHOLD_DEG &&
        Math.abs(ev.lon - anchor.lon) <= GROUP_THRESHOLD_DEG
      ) {
        matched = g;
        break;
      }
    }
    if (matched) {
      matched.push(ev);
    } else {
      groups.push([ev]);
    }
  }

  const out: PositionedEvent[] = [];
  for (const group of groups) {
    if (group.length === 1) {
      const only = group[0]!;
      out.push({ event: only, lon: only.lon, lat: only.lat });
      continue;
    }

    // Place the main event first (at 12 o'clock) and sort the rest chronologically
    const sorted = [...group].sort((a, b) => {
      const aMain = mainEventIds.has(a.id) ? 0 : 1;
      const bMain = mainEventIds.has(b.id) ? 0 : 1;
      if (aMain !== bMain) return aMain - bMain;
      return a.startDayIndex - b.startDayIndex;
    });

    let sumLat = 0;
    let sumLon = 0;
    for (const ev of sorted) {
      sumLat += ev.lat;
      sumLon += ev.lon;
    }
    const centerLat = sumLat / sorted.length;
    const centerLon = sumLon / sorted.length;
    const cosLat = Math.max(0.25, Math.cos((centerLat * Math.PI) / 180));

    const k = sorted.length;
    const radiusLat = k <= 2 ? 0.11 : k <= 4 ? 0.14 : 0.17;
    const radiusLon = radiusLat / cosLat;

    for (let i = 0; i < k; i += 1) {
      const ev = sorted[i]!;
      // Start at top (-PI/2) for odd counts or horizontal split for 2 items
      const angle = k === 2 ? (i === 0 ? 0 : Math.PI) : -Math.PI / 2 + (2 * Math.PI * i) / k;
      out.push({
        event: ev,
        lon: centerLon + radiusLon * Math.cos(angle),
        lat: centerLat + radiusLat * Math.sin(angle),
      });
    }
  }

  return out;
}
