import type { Topology, GeometryCollection } from 'topojson-specification';

export type CategoryId = 'politics' | 'borders' | 'military' | 'economy' | 'culture' | 'society';

export const ALL_CATEGORY_IDS: readonly CategoryId[] = [
  'politics',
  'borders',
  'military',
  'economy',
  'culture',
  'society',
] as const;

export interface CategoryMeta {
  id: CategoryId;
  label: string;
  shortLabel: string;
  color: string;
  /** Compact 24x24 SVG path data for crisp non-color distinction (NFR-07). */
  svgPath: string;
}

export const CATEGORY_META: Record<CategoryId, CategoryMeta> = {
  politics: {
    id: 'politics',
    label: 'Политика и государственность',
    shortLabel: 'Политика',
    color: '#1D4ED8',
    svgPath: 'M3 21h18M4 10h16M6 10v8M10 10v8M14 10v8M18 10v8M12 3l9 5H3l9-5Z',
  },
  borders: {
    id: 'borders',
    label: 'Границы и административное деление',
    shortLabel: 'Границы и АТД',
    color: '#0F766E',
    svgPath: 'M12 2L4 6v12l8 4 8-4V6l-8-4Zm0 4l4 2v8l-4 2-4-2V8l4-2Z',
  },
  military: {
    id: 'military',
    label: 'Военные события',
    shortLabel: 'Военные',
    color: '#B91C1C',
    svgPath: 'M12 2l7 4v6c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6l7-4Z',
  },
  economy: {
    id: 'economy',
    label: 'Экономика и индустриализация',
    shortLabel: 'Экономика',
    color: '#B45309',
    svgPath: 'M3 20h18M4 20V10l5 3V10l5 3V8h6v12M16 12h2M16 15h2',
  },
  culture: {
    id: 'culture',
    label: 'Культура, наука и образование',
    shortLabel: 'Культура',
    color: '#6D28D9',
    svgPath:
      'M4 5.5A2.5 2.5 0 0 1 6.5 3H12v17H6.5A2.5 2.5 0 0 0 4 22V5.5ZM20 5.5A2.5 2.5 0 0 0 17.5 3H12v17h5.5A2.5 2.5 0 0 1 20 22V5.5Z',
  },
  society: {
    id: 'society',
    label: 'Общество и социально-политические движения',
    shortLabel: 'Общество',
    color: '#15803D',
    svgPath:
      'M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM21 19v-1a3 3 0 0 0-2.5-2.96M16.5 3.1a3.5 3.5 0 0 1 0 6.8',
  },
};

export interface EventIndexItem {
  id: string;
  date: string;
  end_date?: string | undefined;
  date_approximate?: boolean | undefined;
  location_approximate?: boolean | undefined;
  title: string;
  category: CategoryId;
  location_name: string;
  region_historical: string;
  lat: number;
  lon: number;
  description: string;
  source_title: string;
  source_url: string;
  primary_image?: string | undefined;
  images_count: number;
  article_path: string;
}

export interface RuntimeEvent extends EventIndexItem {
  startDayIndex: number;
  endDayIndex?: number | undefined;
}

export interface EventsJsonPayload {
  metadata: {
    count: number;
    range_start: string;
    range_end: string;
    categories: CategoryId[];
  };
  events: EventIndexItem[];
}

export interface BorderSource {
  title: string;
  url?: string | undefined;
}

export interface BorderStageRaw {
  stage_id: string;
  title: string;
  valid_from: string;
  valid_to: string;
  geometry_id: string | null;
  line_style: 'dashed' | 'solid';
  area_km2?: number | null | undefined;
  population_est?: number | null | undefined;
  legal_act: string;
  description: string;
  no_border_reason?: string | undefined;
  sources: BorderSource[];
}

export interface RuntimeBorderStage extends BorderStageRaw {
  validFromIndex: number;
  validToIndex: number;
}

export interface BordersTopology extends Topology<{
  borders: GeometryCollection<{ geometry_id: string }>;
}> {
  stages: BorderStageRaw[];
}

export type ActivePanel =
  | { type: 'event'; eventId: string }
  | { type: 'border'; stageId: string }
  | { type: 'cluster'; eventIds: string[] }
  | null;

export interface MapCamera {
  lat: number;
  lng: number;
  zoom: number;
}
