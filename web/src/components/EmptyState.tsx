interface EmptyStateProps {
  icon: 'filter' | 'border' | 'alert';
  title: string;
  description?: string | undefined;
  actionLabel?: string | undefined;
  onAction?: (() => void) | undefined;
  compact?: boolean | undefined;
}

function EmptyIcon({ kind }: { kind: EmptyStateProps['icon'] }) {
  if (kind === 'filter') {
    return (
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.5"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M3 6h18M7 12h10M10 18h4" />
      </svg>
    );
  }
  if (kind === 'border') {
    return (
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.5"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M4 7V5a1 1 0 0 1 1-1h2M17 4h2a1 1 0 0 1 1 1v2M20 17v2a1 1 0 0 1-1 1h-2M7 20H5a1 1 0 0 1-1-1v-2M12 8v8M8 12h8" />
      </svg>
    );
  }
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v4M12 16h.01" />
    </svg>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onAction,
  compact = false,
}: EmptyStateProps) {
  return (
    <div class={`empty-state ${compact ? 'is-compact' : ''} ${icon === 'alert' ? 'is-alert' : ''}`}>
      <span class="empty-state-icon" aria-hidden="true">
        <EmptyIcon kind={icon} />
      </span>
      <div class="empty-state-copy">
        <p class="empty-state-title">{title}</p>
        {description && <p class="empty-state-desc">{description}</p>}
      </div>
      {actionLabel && onAction && (
        <button type="button" class="empty-state-btn" onClick={onAction}>
          {actionLabel}
        </button>
      )}
    </div>
  );
}
