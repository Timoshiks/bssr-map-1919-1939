import { useEffect, useRef, useState } from 'preact/hooks';

import {
  activeCategories,
  appTheme,
  mapCamera,
  mobilePreview,
  runtimeEvents,
  selectedDayIndex,
  selectedPanel,
  setAllCategories,
  setAppTheme,
  toggleCategory,
  toggleMobilePreview,
} from '../state/store';
import { ALL_CATEGORY_IDS, CATEGORY_META } from '../state/types';
import type { CategoryId } from '../state/types';
import { isStoryPlaying, stopStory, storyStepIndex } from '../state/story';
import { buildShareUrl } from '../state/urlSync';
import { CategoryIcon } from './CategoryBadge';

interface CategoryTileGridProps {
  counts: ReadonlyMap<CategoryId, number>;
}

function CategoryTileGrid({ counts }: CategoryTileGridProps) {
  return (
    <div class="cat-tile-grid" role="group" aria-label="Категории событий">
      {ALL_CATEGORY_IDS.map((catId) => {
        const meta = CATEGORY_META[catId];
        const checked = activeCategories.value.has(catId);
        const totalInCat = counts.get(catId) ?? 0;
        return (
          <button
            key={catId}
            type="button"
            role="checkbox"
            aria-checked={checked}
            aria-label={`${meta.label}: ${totalInCat}`}
            title={meta.label}
            class={`cat-tile ${checked ? 'is-on' : ''}`}
            onClick={() => toggleCategory(catId)}
          >
            <span class="cat-tile-top">
              <span class="cat-tile-icon" aria-hidden="true">
                <CategoryIcon category={catId} size={16} />
              </span>
              <span class="cat-tile-count tabular">{totalInCat}</span>
            </span>
            <span class="cat-tile-label">{meta.shortLabel}</span>
          </button>
        );
      })}
    </div>
  );
}

export function TopBar() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [shareFallbackUrl, setShareFallbackUrl] = useState<string | null>(null);
  const [copiedToast, setCopiedToast] = useState(false);
  const headerRef = useRef<HTMLElement | null>(null);
  const shareInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!menuOpen && !filterOpen && shareFallbackUrl === null) return;
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setFilterOpen(false);
        setShareFallbackUrl(null);
      }
    };
    const onPointerDown = (e: PointerEvent): void => {
      const root = headerRef.current;
      if (root && e.target instanceof Node && !root.contains(e.target)) {
        setMenuOpen(false);
        setFilterOpen(false);
        setShareFallbackUrl(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, [menuOpen, filterOpen, shareFallbackUrl]);

  const enabledCount = activeCategories.value.size;
  const totalCats = ALL_CATEGORY_IDS.length;
  const currentTheme = appTheme.value;
  const isMobilePreview = mobilePreview.value;
  const playing = isStoryPlaying.value;

  const toggleStoryPlay = (): void => {
    if (isStoryPlaying.value) {
      stopStory();
      return;
    }
    selectedPanel.value = null;
    storyStepIndex.value = 0;
    isStoryPlaying.value = true;
  };

  const categoryCounts = new Map<CategoryId, number>();
  for (const id of ALL_CATEGORY_IDS) {
    categoryCounts.set(id, 0);
  }
  for (const ev of runtimeEvents.value) {
    categoryCounts.set(ev.category, (categoryCounts.get(ev.category) ?? 0) + 1);
  }

  const handleShare = async (): Promise<void> => {
    const panel = selectedPanel.value;
    const shareUrl = buildShareUrl(window.location.origin, window.location.pathname, {
      dayIndex: selectedDayIndex.value,
      camera: mapCamera.value,
      activeCategories: activeCategories.value,
      eventId: panel?.type === 'event' ? panel.eventId : undefined,
    });

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Интерактивная карта БССР (1918–1939)',
          url: shareUrl,
        });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }

    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(shareUrl);
        setCopiedToast(true);
        setShareFallbackUrl(null);
        setTimeout(() => setCopiedToast(false), 2400);
        return;
      } catch {
        // Fall through to inline input fallback
      }
    }

    setShareFallbackUrl((cur) => (cur ? null : shareUrl));
    setTimeout(() => shareInputRef.current?.select(), 20);
  };

  return (
    <header ref={headerRef} class="top-bar" aria-label="Панель управления картой">
      {/* Desktop toolbar */}
      <div class="top-bar-actions desktop-toolbar">
        <button
          type="button"
          class={`ui-btn ${playing ? 'is-active' : ''}`}
          aria-pressed={playing}
          aria-label={playing ? 'Пауза показа истории' : 'Проиграть историю границ 1918–1939'}
          title={playing ? 'Пауза (Пробел)' : 'Проиграть историю (Пробел)'}
          onClick={toggleStoryPlay}
        >
          {playing ? (
            <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <rect x="6" y="5" width="4" height="14" rx="1" />
              <rect x="14" y="5" width="4" height="14" rx="1" />
            </svg>
          ) : (
            <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M7 4.8v14.4a1 1 0 0 0 1.5.86l11.2-7.2a1 1 0 0 0 0-1.72L8.5 3.94A1 1 0 0 0 7 4.8Z" />
            </svg>
          )}
          <span>{playing ? 'Пауза' : 'История'}</span>
        </button>

        <button
          type="button"
          class={`ui-btn ${filterOpen ? 'is-active' : ''}`}
          aria-expanded={filterOpen}
          aria-controls="category-filter-popover"
          onClick={() => {
            setFilterOpen((v) => !v);
            setShareFallbackUrl(null);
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
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M3 6h18M7 12h10M10 18h4" />
          </svg>
          <span>Категории</span>
          <span class="btn-meta tabular">
            {enabledCount}/{totalCats}
          </span>
        </button>

        <button
          type="button"
          class="ui-btn ui-btn-icon"
          aria-label={currentTheme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему'}
          title={currentTheme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
          onClick={() => setAppTheme(currentTheme === 'dark' ? 'light' : 'dark')}
        >
          {currentTheme === 'dark' ? (
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.75"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
            </svg>
          ) : (
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.75"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
            </svg>
          )}
        </button>

        <button
          type="button"
          class="ui-btn"
          aria-label="Поделиться ссылкой на текущую дату и карту"
          onClick={() => {
            setFilterOpen(false);
            void handleShare();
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
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M16 6l-4-4-4 4M12 2v13" />
          </svg>
          <span>Поделиться</span>
        </button>

        <button
          type="button"
          class="ui-btn desktop-only-btn"
          aria-pressed={isMobilePreview}
          aria-label="Переключить на мобильный вид"
          onClick={() => {
            setFilterOpen(false);
            setShareFallbackUrl(null);
            setMenuOpen(false);
            toggleMobilePreview();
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
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <rect x="6" y="2" width="12" height="20" rx="2" />
            <path d="M12 18h.01" />
          </svg>
          <span>Телефон</span>
        </button>
      </div>

      {/* Mobile toolbar: icon-only circular Menu button (+ quick ПК return button in desktop preview) */}
      <div class="top-bar-actions mobile-toolbar">
        {isMobilePreview && (
          <button
            type="button"
            class="ui-btn ui-btn-pill"
            aria-label="Вернуться к виду для ПК"
            onClick={() => {
              setMenuOpen(false);
              toggleMobilePreview();
            }}
          >
            <span>ПК</span>
          </button>
        )}

        <button
          type="button"
          class={`ui-btn ui-btn-circle ${menuOpen ? 'is-active' : ''}`}
          aria-expanded={menuOpen}
          aria-controls="mobile-menu-drawer"
          aria-label="Открыть меню"
          onClick={() => {
            setMenuOpen((v) => !v);
            setShareFallbackUrl(null);
          }}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            aria-hidden="true"
          >
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
        </button>
      </div>

      {copiedToast && (
        <div class="share-toast" role="status">
          Ссылка скопирована
        </div>
      )}

      {/* Mobile Menu Drawer — Variant A: sliding exclusion pill + 2x3 tactile category tiles */}
      {menuOpen && (
        <div
          id="mobile-menu-drawer"
          class="top-popover menu-drawer"
          role="dialog"
          aria-label="Настройки карты"
        >
          <div class="menu-section">
            <div class="menu-section-head">
              <span class="menu-section-label">Тема оформления</span>
              <button
                type="button"
                class="icon-btn-sm"
                aria-label="Закрыть настройки"
                onClick={() => setMenuOpen(false)}
              >
                <svg
                  width="15"
                  height="15"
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
            <div
              class={`theme-segmented ${currentTheme === 'dark' ? 'is-dark' : ''}`}
              role="group"
              aria-label="Выбор темы"
            >
              <span class="theme-thumb" aria-hidden="true" />
              <button
                type="button"
                class={`theme-opt ${currentTheme === 'light' ? 'is-active' : ''}`}
                aria-pressed={currentTheme === 'light'}
                onClick={() => setAppTheme('light')}
              >
                Светлая
              </button>
              <button
                type="button"
                class={`theme-opt ${currentTheme === 'dark' ? 'is-active' : ''}`}
                aria-pressed={currentTheme === 'dark'}
                onClick={() => setAppTheme('dark')}
              >
                Тёмная
              </button>
            </div>
          </div>

          <div class="menu-section">
            <div class="menu-section-head">
              <span class="menu-section-label tabular">
                Категории {enabledCount}/{totalCats}
              </span>
              <div class="quick-pill-group">
                <button
                  type="button"
                  class={`quick-pill-btn ${enabledCount === totalCats ? 'is-current' : ''}`}
                  onClick={() => setAllCategories(true)}
                >
                  Все
                </button>
                <button
                  type="button"
                  class={`quick-pill-btn ${enabledCount === 0 ? 'is-current' : ''}`}
                  onClick={() => setAllCategories(false)}
                >
                  Снять
                </button>
              </div>
            </div>

            <CategoryTileGrid counts={categoryCounts} />

            {enabledCount === 0 && (
              <div class="filter-empty-note">
                <span>События скрыты</span>
                <button type="button" class="text-btn" onClick={() => setAllCategories(true)}>
                  Включить все
                </button>
              </div>
            )}
          </div>

          <div class="menu-section">
            <button
              type="button"
              class="menu-action-btn"
              onClick={() => {
                setMenuOpen(false);
                void handleShare();
              }}
            >
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.75"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M16 6l-4-4-4 4M12 2v13" />
              </svg>
              <span>Поделиться ссылкой</span>
            </button>
          </div>
        </div>
      )}

      {/* Desktop Category Filter Popover — Variant A: 2x3 tactile toggle tiles */}
      {filterOpen && (
        <div
          id="category-filter-popover"
          class="top-popover filter-popover"
          role="dialog"
          aria-label="Фильтр категорий событий"
        >
          <div class="popover-head">
            <span class="tabular">
              Категории {enabledCount}/{totalCats}
            </span>
            <div class="popover-head-actions">
              <div class="quick-pill-group">
                <button
                  type="button"
                  class={`quick-pill-btn ${enabledCount === totalCats ? 'is-current' : ''}`}
                  onClick={() => setAllCategories(true)}
                >
                  Все
                </button>
                <button
                  type="button"
                  class={`quick-pill-btn ${enabledCount === 0 ? 'is-current' : ''}`}
                  onClick={() => setAllCategories(false)}
                >
                  Снять
                </button>
              </div>
              <button
                type="button"
                class="icon-btn-sm"
                aria-label="Закрыть фильтр"
                onClick={() => setFilterOpen(false)}
              >
                <svg
                  width="15"
                  height="15"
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

          <CategoryTileGrid counts={categoryCounts} />

          {enabledCount === 0 && (
            <div class="filter-empty-note">
              <span>События на карте скрыты</span>
              <button type="button" class="text-btn" onClick={() => setAllCategories(true)}>
                Включить все
              </button>
            </div>
          )}
        </div>
      )}

      {shareFallbackUrl && (
        <div class="top-popover share-popover" role="dialog" aria-label="Ссылка для отправки">
          <div class="popover-head">
            <span>Скопируйте ссылку</span>
            <button
              type="button"
              class="icon-btn-sm"
              aria-label="Закрыть окно ссылки"
              onClick={() => setShareFallbackUrl(null)}
            >
              <svg
                width="15"
                height="15"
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
          <input
            ref={shareInputRef}
            type="text"
            readOnly
            class="share-url-input"
            value={shareFallbackUrl}
            onClick={(e) => e.currentTarget.select()}
            aria-label="Ссылка на текущую дату и карту"
          />
        </div>
      )}
    </header>
  );
}
