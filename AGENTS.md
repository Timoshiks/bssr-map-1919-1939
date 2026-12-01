# AGENTS.md — Интерактивная карта БССР (1919–1939)

Ты — инженер проекта **интерактивной исторической карты БССР (1919–1939)** (статический SPA на Preact + MapLibre GL JS + Python-пайплайн данных). Перед любой задачей читай `Architecture-essentials.md`; детали, границы и матрицу `AC/NFR` сверяй с `DESIGN.md` (§0 имеет приоритет) и `brief.md`.

## Команды

```sh
# Веб-приложение (из папки web/)
npm run dev           # локальный сервер Vite
npm run build         # tsc --noEmit + vite build
npm run check         # format:check + lint + typecheck + test (это же гоняет pre-commit)
npm run format        # автоформатирование Prettier
npm run lint:fix      # автоисправление ESLint
npm run test          # юнит-тесты Vitest

# Проверка данных (из корня репозитория)
python scripts/verify_extremism.py --doc 6b09958745b221.91627404_spisok-ekstremistskix-materialov.doc
python scripts/programmatic_fact_audit.py --strict
```

## ALWAYS

- Активировать git-хуки после клонирования (`cd web && npm install` ставит `core.hooksPath=.githooks`) и убеждаться, что `npm run check` зелёный перед завершением задачи.
- Загружать тяжёлые ресурсы (`maplibre-gl`, `article.html`, WebP-фото) лениво, чтобы не ломать стартовый бюджет Slow 4G (`NFR-05`).
- Проверять `borders.topo.json` на бюджет ≤ 30 КБ gzip и валидную топологию при любых правках геометрии.
- Пропускать обновления `data/` и `events/` через `verify_extremism.py` и подтверждать `0 matches`.
- Писать юнит-тест в `web/src/**/*.test.ts` на каждую нетривиальную чистую функцию (даты, окна ±30 дней, ключевые даты, парсер URL).

## ASK FIRST

- Изменение продуктовых требований в `brief.md`, списка 6 категорий или состава 11 этапов границ.
- Добавление новых runtime-зависимостей в `web/package.json` (из-за жёсткого бюджета `NFR-05`).
- Смена источника тайлов/геометрии (OpenFreeMap → собственный PMTiles) или структуры публичного URL (`?d=&lat=&lng=&z=&ev=&cat=`).

## NEVER

- Обходить pre-commit хук (`git commit --no-verify`) или ослаблять правила в `web/eslint.config.js` / `web/tsconfig.json`.
- Удалять, переименовывать или коммитить локальный файл `6b09958745b221.91627404_spisok-ekstremistskix-materialov.doc` (он в `.gitignore`).
- Включать в приложение бэкенд, регистрацию, cookies, трекинг/аналитику (`NFR-08`, `NFR-09`) или клиентский Markdown-парсер.
- Менять позицию/зум карты при открытии или закрытии карточки события (`AC-19`).

## Примеры правильных паттернов

```ts
// Работа с датами и видимым окном (src/state/*) — только через dayIndex (UTC)
import { isoToDayIndex, formatRuLong } from './dateIndex';

export function isEventVisible(day: number, start: number, end?: number): boolean {
  return end !== undefined ? day >= start && day <= end : Math.abs(day - start) <= 30;
}
```

```ts
// Обновление точек карты (src/map/eventsLayer.ts) — diff-skip + один setData в полёте
if (nextSignature === lastSignature) return;
if (inFlight) {
  pendingFC = nextFC;
  return;
}
lastSignature = nextSignature;
inFlight = true;
source.setData(nextFC);
```
