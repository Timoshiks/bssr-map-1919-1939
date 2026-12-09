import { CATEGORY_META } from '../state/types';
import type { CategoryId } from '../state/types';

interface CategoryIconProps {
  category: CategoryId;
  size?: number | undefined;
}

export function CategoryIcon({ category, size = 16 }: CategoryIconProps) {
  const meta = CATEGORY_META[category];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.75"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d={meta.svgPath} />
    </svg>
  );
}

interface CategoryBadgeProps {
  category: CategoryId;
  compact?: boolean | undefined;
}

export function CategoryBadge({ category, compact = false }: CategoryBadgeProps) {
  const meta = CATEGORY_META[category];
  return (
    <span class="cat-badge">
      <CategoryIcon category={category} size={14} />
      <span>{compact ? meta.shortLabel : meta.label}</span>
    </span>
  );
}
