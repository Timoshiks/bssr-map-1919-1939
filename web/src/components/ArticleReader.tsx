import { useEffect, useState } from 'preact/hooks';

import { formatRuLong } from '../state/dateIndex';
import { readerEventId } from '../state/store';
import type { RuntimeEvent } from '../state/types';
import { CategoryBadge } from './CategoryBadge';

interface ArticleReaderProps {
  event: RuntimeEvent;
}

const articleCache = new Map<string, string>();

export function ArticleReader({ event }: ArticleReaderProps) {
  const cached = articleCache.get(event.id) ?? null;
  const [html, setHtml] = useState<string | null>(cached);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        readerEventId.value = null;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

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
          setError('Не удалось загрузить текст статьи. Попробуйте снова.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [event.id, event.article_path]);

  return (
    <div
      class="reader-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={`Полная статья: ${event.title}`}
    >
      <div class="reader-topbar">
        <button
          type="button"
          class="reader-back-btn"
          aria-label="Назад к карте"
          onClick={() => {
            readerEventId.value = null;
          }}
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

      <article class="reader-body">
        {html === null && error === null && <p class="reader-status">Загрузка статьи…</p>}
        {error !== null && <p class="reader-status is-error">{error}</p>}
        {/* html comes exclusively from build-time escaped & sanitized scripts/export_web_data.py */}
        {html !== null && <div class="article-prose" dangerouslySetInnerHTML={{ __html: html }} />}
      </article>
    </div>
  );
}
