# -*- coding: utf-8 -*-
"""
Синхронизация оформленных статей v2_full (events/*/article.md)
с summary.json, data/events_1919_1939.json, .geojson, .csv и docs/events_1919_1939.md.
"""

from __future__ import annotations

import csv
import datetime as dt
import json
import os
import re

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(BASE_DIR, "data")
DOCS_DIR = os.path.join(BASE_DIR, "docs")
EVENTS_DIR = os.path.join(BASE_DIR, "events")

EVENTS_JSON_PATH = os.path.join(DATA_DIR, "events_1919_1939.json")
EVENTS_GEOJSON_PATH = os.path.join(DATA_DIR, "events_1919_1939.geojson")
EVENTS_CSV_PATH = os.path.join(DATA_DIR, "events_1919_1939.csv")
EVENTS_MD_PATH = os.path.join(DOCS_DIR, "events_1919_1939.md")

MARKER = "<!-- ARTICLE_FORMAT: v2_full -->"


def main() -> None:
    with open(EVENTS_JSON_PATH, "r", encoding="utf-8") as f:
        root = json.load(f)
    events = root["events"]

    v2_count = 0
    for ev in events:
        eid = ev["id"]
        art_path = os.path.join(EVENTS_DIR, eid, "article.md")
        sum_path = os.path.join(EVENTS_DIR, eid, "summary.json")

        with open(art_path, "r", encoding="utf-8") as f:
            art_text = f.read()
        with open(sum_path, "r", encoding="utf-8") as f:
            summary = json.load(f)

        is_v2 = MARKER in art_text[:120]
        if is_v2:
            v2_count += 1
        words_count = len(re.findall(r"[а-яёa-zіў0-9-]+", art_text, flags=re.IGNORECASE))

        summary["article_format"] = "v2_full" if is_v2 else "v1_extract"
        summary["article_chars"] = len(art_text)
        summary["article_words"] = words_count
        with open(sum_path, "w", encoding="utf-8") as f:
            json.dump(summary, f, ensure_ascii=False, indent=2)

        ev["article_format"] = summary["article_format"]
        ev["article_chars"] = len(art_text)
        ev["article_words"] = words_count

    root["metadata"]["v2_articles_count"] = v2_count
    root["metadata"]["articles_synced_at"] = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    with open(EVENTS_JSON_PATH, "w", encoding="utf-8") as f:
        json.dump(root, f, ensure_ascii=False, indent=2)

    geojson_payload = {
        "type": "FeatureCollection",
        "name": "belarus_historical_events_1919_1939",
        "features": [
            {
                "type": "Feature",
                "id": e["id"],
                "geometry": {"type": "Point", "coordinates": [e["lon"], e["lat"]]},
                "properties": {
                    "id": e["id"],
                    "date": e["date"],
                    "year": e["year"],
                    "title": e["title"],
                    "category": e["category"],
                    "location_name": e["location_name"],
                    "region_historical": e["region_historical"],
                    "on_modern_belarus_territory": e["on_modern_belarus_territory"],
                    "event_scope": e["event_scope"],
                    "coord_precision": e["coord_precision"],
                    "description": e["description"],
                    "primary_image": e.get("primary_image"),
                    "images_count": e.get("images_count", 0),
                    "article_md_path": e.get("article_md_path"),
                    "article_format": e.get("article_format"),
                    "article_chars": e.get("article_chars", 0),
                    "article_words": e.get("article_words", 0),
                    "source_article_url": e.get("source_article_url"),
                },
            }
            for e in events
        ],
    }
    with open(EVENTS_GEOJSON_PATH, "w", encoding="utf-8") as f:
        json.dump(geojson_payload, f, ensure_ascii=False, indent=2)

    csv_fields = [
        "id", "date", "year", "title", "category", "location_name",
        "region_historical", "on_modern_belarus_territory", "event_scope",
        "lat", "lon", "coord_precision", "description",
        "primary_image", "images_count", "article_md_path",
        "article_format", "article_chars", "article_words", "source_article_url",
    ]
    with open(EVENTS_CSV_PATH, "w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=csv_fields)
        writer.writeheader()
        for e in events:
            writer.writerow({k: e.get(k, "") for k in csv_fields})

    lines_ev = [
        "# Исторические события Беларуси (1919–1939)",
        "",
        f"> Проверенный и геокодированный каталог: **{len(events)} событий** за 1919–1939 годы (охвачены все 21 год).",
        f"> Под каждое событие подготовлена подробная оформленная статья (`v2_full`: **{v2_count}/{len(events)}**) с локальными архивными фотографиями (`events/<ID>/images/`).",
        "",
        "## Сводка по годам",
        "",
    ]
    for y in sorted({e["year"] for e in events}):
        y_events = [e for e in events if e["year"] == y]
        lines_ev.append(f"### {y} год ({len(y_events)} событий)")
        lines_ev.append("")
        lines_ev.append("| Дата | Событие | Место | Координаты | Статья и фото |")
        lines_ev.append("| :--- | :--- | :--- | :--- | :--- |")
        for e in y_events:
            mod_note = "" if e["on_modern_belarus_territory"] else " *(истор. центр)*"
            art_link = f"[статья ({e.get('article_words', 0)} сл.)](file:///c:/Users/negui/mapproj/{e['article_md_path']})"
            img_link = (
                f"[фото ({e.get('images_count', 0)})](file:///c:/Users/negui/mapproj/{e['primary_image']})"
                if e.get("primary_image")
                else "нет"
            )
            lines_ev.append(
                f"| `{e['date']}` | **{e['title']}** — {e['description']} | {e['location_name']}{mod_note} | `{e['lat']:.4f}, {e['lon']:.4f}` | {art_link} / {img_link} |"
            )
        lines_ev.append("")

    with open(EVENTS_MD_PATH, "w", encoding="utf-8") as f:
        f.write("\n".join(lines_ev))

    print(f"SYNC_OK: events={len(events)}, v2_articles={v2_count}")


if __name__ == "__main__":
    main()
