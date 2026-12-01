# Architecture Essentials — Карта БССР (1919–1939)

> Постоянная одностраничная выжимка из [DESIGN.md](DESIGN.md) и [brief.md](brief.md). Полные спецификации, матрица `AC/NFR` и обоснования — в `DESIGN.md`.

## Стек и хостинг

- **Приложение:** статический SPA без бэкенда и ПДн (`web/`): **Vite + TypeScript (strict) + Preact + `@preact/signals` + MapLibre GL JS**. React не используется.
- **Карта (`AC-14`):** векторные тайлы OpenFreeMap/Protomaps + кастомный `web/public/map-style.json` без слоёв `boundary`/`admin_0`, без современных подписей стран/областей и современных водохранилищ.
- **Границы (`AC-10..13`):** единый **TopoJSON** `borders.topo.json` (общие дуги, квантование `1e5`, бюджет **≤ 30 КБ gzip**), 11 этапов (`BR-1919-01`..`BR-1939-01`): 8 этапов с полигонами БССР (7 уникальных контуров, `BR-1938-01` переиспользует `BR-1926-01`), а для не-БССР этапов (`BR-1919-03`, `BR-1920-01`, `BR-1920-03`) — `geometry_id: null` и баннер `AC-12` с пояснением. Переключение через `setFilter` по `stage_id`.
- **Данные (`NFR-05`, `NFR-10`):** лёгкий индекс `events.json` (≤ 50 КБ gzip) грузится при старте; предрендеренные `article.html` и один размер WebP-фото (960 px) грузятся лениво при открытии карточки.
- **Деплой:** GitHub Pages / Cloudflare Pages (`base: './'`).

## Структура репозитория

```text
mapproj/
├── brief.md                      # Продуктовые требования (AC-01..31, NFR-01..10)
├── DESIGN.md                     # Полная спецификация (ревизия 1.1 в §0 имеет приоритет)
├── Architecture-essentials.md    # Этот файл
├── AGENTS.md                     # Правила и команды для агентов
├── .githooks/pre-commit          # Блокирует коммит при ошибках format/lint/typecheck/test
├── data/                         # Источник правды: events_1919_1939.json, borders_1919_1939.json, схемы
├── events/<EV-ID>/               # Исходные статьи article.md (v2_full) и 3 фото на событие
├── scripts/                      # Python-пайплайн: verify_extremism.py, export_web_data.py
└── web/
    ├── public/                   # map-style.json + сгенерированные data/ и events/ (в .gitignore)
    └── src/
        ├── state/                # dateIndex.ts (UTC), store.ts (signals), urlSync.ts
        ├── map/                  # MapCanvas.tsx, bordersLayer.ts, eventsLayer.ts (MapLibre только здесь)
        └── components/           # TimelineBar, CategoryFilter, EventSheet, ArticleReader, BorderSheet, ClusterList
```

## 8 жёстких правил архитектуры

1. **Календарь — только UTC `dayIndex` (`0..7669`).** Вся календарная логика живёт в `web/src/state/dateIndex.ts`; локальные методы `Date` и `Intl` с суффиксом « г.» запрещены.
2. **Бюджет ползунка (`NFR-04` ≤ 200 мс):** `setData` вызывается только при изменении набора видимых `id` и не более одного вызова в полёте (`src/map/eventsLayer.ts`); `setFilter` границ — только при смене `stage_id`; `@preact/signals` не перерисовывают дерево UI на каждый `input`.
3. **Никакой записи URL во время протяжки:** `history.replaceState` только через `src/state/urlSync.ts` с дебаунсом ≥ 400 мс и по `moveend` (защита от `SecurityError` в Safari).
4. **Точный выбор даты и группировка засечек (`AC-02`, `AC-06`, `AC-07`):** на мобильном тап по дате открывает `<input type="date">`, засечки сгруппированы по годам (7 целей вместо слипшихся 11), отступ трека от краёв ≥ 20 px.
5. **Изоляция MapLibre и защита кликов (`AC-13`, `AC-19`, `AC-22`):** импорт `maplibre-gl` разрешён только в `src/map/**`; хит-тест маркеров с допуском 22 px проверяется до полигона границы; тап по карте при открытой шторке закрывает шторку; кластер с одинаковыми координатами (или `expansionZoom > clusterMaxZoom`) открывает список, а не зумит; закрытие карточки не двигает камеру.
6. **Нижняя шторка не перекрывает ползунок (`NFR-02`):** на `< 768 px` шторка предпросмотра (`~45vh`) располагается строго над закреплённым `TimelineBar`; полная статья с галереей открывается в модальном `ArticleReader` с заранее санитизированным HTML.
7. **Не только цвет (`NFR-06`, `NFR-07`):** 6 категорий датасета различаются цветом + SVG-иконкой + подписью; текст ≥ 16 px, контраст ≥ 4.5:1; версия границы подписана текстом в шкале и карточке.
8. **Гигиена данных и старт (`NFR-05`, `NFR-10`):** app shell с ползунком интерактивен до загрузки MapLibre (`import()`). Любое добавление событий проходит `verify_extremism.py` (0 совпадений со списком РБ) и `export_web_data.py` без правки кода `web/src/`.
