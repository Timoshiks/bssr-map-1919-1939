# -*- coding: utf-8 -*-
"""
Добавление опциональных полей v1 (`end_date`, `date_approximate`, `location_approximate`)
в `data/events_1919_1939.json` без изменения инвариантов паспорта (`date`, `lat`, `lon`, `category`, `title`).
"""

from __future__ import annotations

import json
import os

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EVENTS_JSON_PATH = os.path.join(BASE_DIR, "data", "events_1919_1939.json")

# Многодневные события с подтверждённой датой окончания (строго > date) для AC-17
MULTI_DAY_END_DATES: dict[str, str] = {
    "EV-1919-04": "1919-02-03",  # I Всебелорусский съезд Советов (2–3 февраля 1919)
    "EV-1920-06": "1920-09-29",  # Неманское сражение (20–29 сентября 1920)
    "EV-1920-10": "1920-12-17",  # II Всебелорусский съезд Советов (13–17 декабря 1920)
    "EV-1926-02": "1926-11-21",  # Академическая конференция (14–21 ноября 1926)
    "EV-1935-02": "1935-08-31",  # Нарочанская забастовка рыбаков (июнь–август 1935)
    "EV-1939-05": "1939-09-20",  # Скидельское восстание (до 20 сентября 1939)
    "EV-1939-06": "1939-09-22",  # Бои за Гродно (20–22 сентября 1939)
    "EV-1939-09": "1939-10-28",  # Передача Вильно Литве (вывод администрации 27–28 окт. 1939)
    "EV-1939-10": "1939-10-30",  # Народное собрание Западной Беларуси (28–30 октября 1939)
}

# Реальные точные даты, выпадающие на 1-е число месяца (НЕ являются приблизительными)
EXACT_FIRST_OF_MONTH: set[str] = {
    "EV-1919-01",  # 1919-01-01 Провозглашение ССРБ
    "EV-1920-05",  # 1920-08-01 Занятие Брест-Литовска
    "EV-1922-03",  # 1922-05-01 Маёвка 1 мая
    "EV-1929-01",  # 1929-01-01 Торжественное открытие БелАН в 10-ю годовщину БССР
    "EV-1931-05",  # 1931-05-01 Первомайские демонстрации
    "EV-1939-03",  # 1939-09-01 Начало Второй мировой войны
}


def main() -> None:
    with open(EVENTS_JSON_PATH, "r", encoding="utf-8") as f:
        root = json.load(f)

    end_count = 0
    date_approx_count = 0
    loc_approx_count = 0

    for ev in root["events"]:
        eid = ev["id"]

        if eid in MULTI_DAY_END_DATES:
            ev["end_date"] = MULTI_DAY_END_DATES[eid]
            assert ev["end_date"] > ev["date"], f"{eid}: end_date must be > date"
            end_count += 1
        elif "end_date" in ev:
            del ev["end_date"]

        is_date_approx = (ev["date"].endswith("-01") and eid not in EXACT_FIRST_OF_MONTH) or eid == "EV-1935-02"
        if is_date_approx:
            ev["date_approximate"] = True
            date_approx_count += 1
        elif "date_approximate" in ev:
            del ev["date_approximate"]

        if ev.get("coord_precision") != "city":
            ev["location_approximate"] = True
            loc_approx_count += 1
        elif "location_approximate" in ev:
            del ev["location_approximate"]

    with open(EVENTS_JSON_PATH, "w", encoding="utf-8") as f:
        json.dump(root, f, ensure_ascii=False, indent=2)

    print(
        f"ENRICH_OK: events={len(root['events'])}, "
        f"end_date={end_count}, date_approximate={date_approx_count}, location_approximate={loc_approx_count}"
    )


if __name__ == "__main__":
    main()
