# BRIEF — Интерактивная карта БССР (1919–1939)

> Документ отвечает на вопросы ЧТО строим и ДЛЯ КОГО. Технологий, фреймворков, структур данных и кода здесь нет: это решается в DESIGN.md.

## 1. Суть продукта (Product Vision)

Интерактивная историческая карта Белорусской ССР за 1919–1939 гг. Пользователь двигает временной ползунок внизу экрана, а карта показывает, как менялись границы БССР и какие события происходили к выбранной дате, с точной привязкой к месту.

Проблема: границы БССР в этот период менялись несколько раз, и по учебнику или статичным картинкам динамику понять трудно.

Главный сценарий: школьник на телефоне готовится к уроку, двигает ползунок на нужную дату и сразу видит границы и события.

## 2. Целевая аудитория (Personas)

| Персона | Описание | Главная потребность |
|---|---|---|
| Школьник (основной) | 12–17 лет, смартфон, изучает историю Беларуси | Быстро найти информацию по дате, наглядно увидеть границы |
| Учитель истории | Показывает карту на уроке | Показать классу динамику границ и конкретные события |
| Любознательный пользователь | Приходит по ссылке | Исследовать карту без регистрации и подготовки |

Допущения: пользователь не разбирается в исторической географии; основное устройство — смартфон в вертикальной ориентации; язык интерфейса и контента — русский.

### 2.1. Платформа, эталонные вьюпорты и ключевые сценарии состояний

- **Mobile-first (`390×844 px`, диапазон `360–430 px`):** базовый экран школьника и быстрого превью `Телефон` на десктопе. Управление одной рукой в нижней трети экрана (таймлайн и шторка), верхняя зона карты остаётся свободной для чтения контуров.
- **Desktop (`1440×900 px`, `≥ 768 px`):** экран учителя на проекторе/ноутбуке и вдумчивого чтения архивных статей. Боковая карточка `400 px` слева, полноширинная линейка `1918–1939` снизу, компактный ридер `660 px`.
- **Пустые и переходные состояния (Empty States):**
  1. На выбранный год/дату нет событий по включённым категориям (пользователь снял чекбоксы фильтра).
  2. Исторический период без самостоятельного контура БССР (`12–30 июля 1920`, `октябрь 1920 — март 1921`) — объяснение исторической причины прямо поверх спокойной карты.
  3. Недоступен WebGL / обрыв загрузки статьи — текстовый режим хроники без поломки навигации по датам.

## 3. Функциональные требования (Acceptance Criteria — EARS)

**Термины**
- *Выбранная дата* — дата, выставленная на ползунке.
- *Версия границы* — набор границ БССР, действующий с определённой даты до следующей версии.
- *Событие* — историческое событие с датой (или периодом), местом, категорией и источником.
- *Ключевая дата* — дата начала любой версии границы или дата начала любого события из активных (не скрытых фильтром) категорий.

### [Модуль: Временная шкала]

- **AC-01:** The system SHALL display a timeline slider at the bottom of the screen.
- **AC-02:** The system SHALL let the user select any date from 1919-01-01 to 1939-12-31 inclusive with a precision of one day.
- **AC-03:** The system SHALL display the selected date at all times in the Russian long format (e.g. «17 сентября 1939»).
- **AC-04:** WHEN the user moves the slider, THEN the system SHALL update the borders and events for the new selected date without reloading the page.
- **AC-05:** WHERE the device has a touch screen, the system SHALL render the slider handle with a touch target of at least 44×44 px.
- **AC-06:** The system SHALL mark the start date of every border version on the slider scale.
- **AC-07:** WHEN the user taps a mark on the slider scale, THEN the system SHALL set the selected date to the date of that mark.
- **AC-08:** The system SHALL provide "previous key date" and "next key date" controls that set the selected date to the nearest key date (among border versions and events of currently enabled categories) before or after the current selected date.
- **AC-09:** IF no key date exists before (after) the selected date, THEN the system SHALL disable the "previous" ("next") control.

### [Модуль: Границы БССР]

- **AC-10:** The system SHALL draw the BSSR border of the border version valid on the selected date.
- **AC-11:** WHEN the selected date reaches the start date of another border version, THEN the system SHALL replace the drawn border with that version.
- **AC-12:** WHILE the selected date falls into a period that has no border version, the system SHALL hide the BSSR border and SHALL display a message stating that no border is shown for this date and why.
- **AC-13:** WHEN the user taps inside the drawn BSSR territory outside any marker, THEN the system SHALL open a card with the version name, its validity period, a description of what changed, and the source.
- **AC-14:** The system SHALL NOT display modern state borders on the base map.

### [Модуль: События]

- **AC-15:** The system SHALL place each event marker at the exact geographic coordinates of the event.
- **AC-16:** WHILE the selected date is within 30 days before or after the date of a single-date event, the system SHALL show the marker of that event.
- **AC-17:** WHILE the selected date lies between the start and end dates (inclusive) of a multi-day event, the system SHALL show the marker of that event.
- **AC-18:** WHEN the user taps an event marker, THEN the system SHALL open a card with the title, date (or period), place name, preview photo, description, source, and an option to open the full article with its photo gallery.
- **AC-19:** WHEN the user closes an event card, THEN the system SHALL keep the selected date, map position, and zoom level unchanged.
- **AC-20:** IF two or more event markers are less than 40 px apart on the screen, THEN the system SHALL replace them with one group marker showing the number of events.
- **AC-21:** WHEN the user taps a group marker, THEN the system SHALL zoom the map in to the extent of the grouped events.
- **AC-22:** IF grouped events share identical coordinates, THEN the system SHALL show a list of these events instead of zooming.
- **AC-23:** The system SHALL assign each event to exactly one category from the fixed list: Политика и государственность, Границы и административное деление, Военные события, Экономика и индустриализация, Культура, наука и образование, Общество и социально-политические движения.
- **AC-24:** WHEN the user disables a category in the filter, THEN the system SHALL hide all events of that category.

### [Модуль: Карта и навигация]

- **AC-25:** The system SHALL let the user pan and zoom the map by drag and pinch gestures on touch devices, and by drag and mouse wheel on desktop.
- **AC-26:** WHEN the application opens without a shared link, THEN the system SHALL center the map on the BSSR territory and set the selected date to 1919-01-01.
- **AC-27:** WHEN the user taps "Share", THEN the system SHALL produce a link that contains the selected date and the map position.
- **AC-28:** WHEN the user opens a shared link, THEN the system SHALL open with the date and map position from that link.
- **AC-29:** IF a shared link contains a date outside 1919-01-01…1939-12-31 or in an invalid format, THEN the system SHALL open in the default state defined in AC-26.

### [Модуль: Достоверность контента]

- **AC-30:** The system SHALL attach at least one source to every border version and every event, and SHALL show it in the corresponding card.
- **AC-31:** IF an event has the "approximate" flag for its date or location, THEN the event card SHALL display the label «приблизительно» next to the flagged value.

## 4. Нефункциональные требования (NFRs)

**Адаптивность и платформа**
- **NFR-01:** WHERE the viewport width is between 360 px and 430 px, the system SHALL provide every function from section 3 without horizontal page scrolling.
- **NFR-02:** WHERE the viewport width is below 768 px, the system SHALL open border and event cards as a bottom panel that leaves the slider fully visible and operable.
- **NFR-03:** The system SHALL work without installation in the two latest major versions of Chrome, Safari (iOS and macOS), Firefox, and Edge.

**Производительность**
- **NFR-04:** WHEN the user moves the slider, THEN the system SHALL render the updated map within 200 ms on a mid-range smartphone (the reference device is fixed in the test plan).
- **NFR-05:** WHEN a first-time visitor opens the application on a Slow 4G network profile, THEN the system SHALL display the map with the slider and accept user input within 3 seconds.

**Доступность**
- **NFR-06:** The system SHALL render body text at 16 px or larger with a text-to-background contrast ratio of at least 4.5:1.
- **NFR-07:** The system SHALL NOT use color as the only means to distinguish event categories or border versions; each SHALL also differ by a label, icon, or pattern.

**Приватность**
- **NFR-08:** The system SHALL NOT require registration or login.
- **NFR-09:** The system SHALL NOT collect personally identifiable information.

**Сопровождаемость**
- **NFR-10:** WHEN the owner adds a new event with all required fields (title, date or period, coordinates, category, description, source), THEN the system SHALL show it on the map without a code change.

## 5. Границы скоупа (Explicitly NOT doing in v1)

- Вкладка с тестами и викторинами (запланирована после v1; требований к ней в этом документе нет).
- Регистрация, аккаунты, личный кабинет, прогресс пользователя.
- Комментарии, лайки и любой пользовательский контент.
- Любые даты вне 1919–1939 гг.
- Административное деление внутри БССР (округа, районы): только внешняя граница республики.
- Слои статистики и демографии.
- Автоматическое «проигрывание» времени: ползунок управляется только вручную.
- Языки интерфейса, кроме русского.
- Видео и аудио в карточках (в v1 поддерживаются только текст, полные статьи и фотографии с атрибуцией и ссылками на источники).
- Текстовый поиск по событиям.
- Офлайн-режим.
- Панель администратора для редактирования контента.
- Нативные мобильные приложения: только веб.
