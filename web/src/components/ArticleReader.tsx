import { useCallback, useEffect, useRef, useState } from 'preact/hooks';

import { formatRuLong } from '../state/dateIndex';
import { readerEventId } from '../state/store';
import { isHorizontalSwipeBack } from '../state/swipeBack';
import type { RuntimeEvent } from '../state/types';
import { pushArticleHistoryEntry } from '../state/urlSync';
import { CategoryBadge } from './CategoryBadge';
import { EmptyState } from './EmptyState';

interface ArticleReaderProps {
  event: RuntimeEvent;
}

const articleCache = new Map<string, string>();

export function ArticleReader({ event }: ArticleReaderProps) {
  const cached = articleCache.get(event.id) ?? null;
  const [html, setHtml] = useState<string | null>(cached);
  const [error, setError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  const pushedHistoryRef = useRef(false);
  const closedByPopStateRef = useRef(false);
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);

  const closeReader = useCallback(() => {
    if (pushedHistoryRef.current && !closedByPopStateRef.current) {
      pushedHistoryRef.current = false;
      window.history.back();
      return;
    }
    readerEventId.value = null;
  }, []);

  useEffect(() => {
    closedByPopStateRef.current = false;
    pushedHistoryRef.current = pushArticleHistoryEntry(event.id);

    const onPopState = (): void => {
      closedByPopStateRef.current = true;
      pushedHistoryRef.current = false;
      readerEventId.value = null;
    };

    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
    };
  }, [event.id]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        closeReader();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [closeReader]);

  useEffect(() => {
    const existing = articleCache.get(event.id);
    if (existing !== undefined) {
      setHtml(existing);
      setError(null);
      return;
    }

    let cancelled = false;
    setHtml(null);
    setError(null);

    fetch(`./${event.article_path}`)
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        return res.text();
      })
      .then((text) => {
        articleCache.set(event.id, text);
        if (!cancelled) {
          setHtml(text);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('Не удалось загрузить текст статьи');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [event.id, event.article_path, retryNonce]);

  const handleTouchStart = (e: TouchEvent): void => {
    if (e.touches.length !== 1) {
      touchStartRef.current = null;
      return;
    }
    const touch = e.touches[0];
    if (!touch) return;
    touchStartRef.current = { x: touch.clientX, y: touch.clientY, time: Date.now() };
  };

  const handleTouchEnd = (e: TouchEvent): void => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || e.changedTouches.length !== 1) return;
    const end = e.changedTouches[0];
    if (!end) return;
    if (
      isHorizontalSwipeBack({
        dx: end.clientX - start.x,
        dy: end.clientY - start.y,
        elapsedMs: Date.now() - start.time,
      })
    ) {
      closeReader();
    }
  };

  return (
    <div
      class="reader-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={`Полная статья: ${event.title}`}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          closeReader();
        }
      }}
    >
      <div class="reader-sheet">
        <header class="reader-header">
          <div class="reader-topbar">
            <button
              type="button"
              class="reader-back-btn"
              aria-label="Вернуться к карте"
              onClick={closeReader}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M15 18l-6-6 6-6" />
              </svg>
            </button>
            <div class="reader-topbar-meta">
              <span class="reader-topbar-date">{formatRuLong(event.startDayIndex)}</span>
              <CategoryBadge category={event.category} compact />
            </div>
          </div>
          <h1 class="reader-header-title">{event.title}</h1>
        </header>

        <article class="reader-body">
          {html === null && error === null && (
            <div class="reader-skeleton" role="status" aria-label="Загрузка статьи">
              <div class="reader-skel-title" />
              <div class="reader-skel-line" />
              <div class="reader-skel-line" />
              <div class="reader-skel-line is-short" />
            </div>
          )}
          {error !== null && (
            <div class="reader-empty-wrap">
              <EmptyState
                icon="alert"
                title={error}
                description="Проверьте подключение и запросите материал повторно"
                actionLabel="Повторить загрузку"
                onAction={() => setRetryNonce((n) => n + 1)}
              />
            </div>
          )}
          {/* html comes exclusively from build-time escaped & sanitized scripts/export_web_data.py */}
          {html !== null && (
            <div class="article-prose" dangerouslySetInnerHTML={{ __html: html }} />
          )}
        </article>

        <div class="reader-mobile-footer" aria-hidden="true" />
      </div>
    </div>
  );
}
