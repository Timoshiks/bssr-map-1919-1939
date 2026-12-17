# -*- coding: utf-8 -*-
"""
Экспорт данных проекта для веб-приложения (`web/public/`):
1. Компактный индекс `web/public/data/events.json` (<= 50 КБ gzip) с кодами 6 категорий.
2. Копия `data/borders.topo.json` в `web/public/data/borders.topo.json`.
3. Оптимизация 381 иллюстрации в единый формат WebP (`width <= 960px`) в `web/public/events/<ID>/images/`.
4. Предрендеринг и санитизация статей `events/<ID>/article.md` -> `web/public/events/<ID>/article.html`
   с переписыванием относительных путей картинок на `.webp`.
"""

from __future__ import annotations

import gzip
import html
import json
import os
import re
import shutil
from typing import Any

from PIL import Image, ImageOps

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(BASE_DIR, "data")
EVENTS_SRC_DIR = os.path.join(BASE_DIR, "events")
WEB_PUBLIC_DIR = os.path.join(BASE_DIR, "web", "public")
WEB_DATA_DIR = os.path.join(WEB_PUBLIC_DIR, "data")
WEB_EVENTS_DIR = os.path.join(WEB_PUBLIC_DIR, "events")

EVENTS_IN_JSON = os.path.join(DATA_DIR, "events_1919_1939.json")
BORDERS_IN_TOPO = os.path.join(DATA_DIR, "borders.topo.json")
EVENTS_OUT_JSON = os.path.join(WEB_DATA_DIR, "events.json")
BORDERS_OUT_TOPO = os.path.join(WEB_DATA_DIR, "borders.topo.json")

MAX_EVENTS_GZIP_BYTES = 51_200
MAX_IMG_WIDTH = 960

CATEGORY_MAP: dict[str, str] = {
    "политика и государственность": "politics",
    "границы и административное деление": "borders",
    "военные события": "military",
    "экономика и индустриализация": "economy",
    "культура, наука и образование": "culture",
    "общество и социально-политические движения": "society",
}

IMAGE_MD_RE = re.compile(r"^!\[([^\]]*)\]\(([^)]+)\)$")


def to_webp_rel_path(rel_file: str) -> str:
    stem, _ = os.path.splitext(rel_file.replace("\\", "/"))
    return f"{stem}.webp"


def safe_url(url: str, event_id: str) -> str:
    u = url.strip()
    if u.startswith(("https://", "http://")):
        return u
    if u.startswith("images/"):
        return f"events/{event_id}/{to_webp_rel_path(u)}"
    if u.startswith("events/"):
        return u
    return "#"


def render_inline(text: str, event_id: str) -> str:
    tokens: list[str] = []

    def stash(html_fragment: str) -> str:
        idx = len(tokens)
        tokens.append(html_fragment)
        return f"\x00T{idx}\x00"

    # Сначала вырезаем ссылки и инлайн-код до общего экранирования
    def repl_code(m: re.Match[str]) -> str:
        return stash(f"<code>{html.escape(m.group(1), quote=False)}</code>")

    def repl_link(m: re.Match[str]) -> str:
        label = html.escape(m.group(1), quote=False)
        href = html.escape(safe_url(m.group(2), event_id), quote=True)
        # Не выводим внешние ссылки на источники в пользовательских статьях
        if href.startswith(("https://", "http://")):
            return stash(label)
        return stash(f'<a href="{href}">{label}</a>')

    work = re.sub(r"`([^`]+)`", repl_code, text)
    work = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", repl_link, work)
    work = html.escape(work, quote=False)
    work = re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", work)
    work = re.sub(r"(?<!\*)\*([^*]+)\*(?!\*)", r"<em>\1</em>", work)

    for idx, frag in enumerate(tokens):
        work = work.replace(f"\x00T{idx}\x00", frag)
    return work


def parse_table_row(line: str) -> list[str]:
    stripped = line.strip()
    if stripped.startswith("|"):
        stripped = stripped[1:]
    if stripped.endswith("|"):
        stripped = stripped[:-1]
    return [c.strip() for c in stripped.split("|")]


def is_separator_row(line: str) -> bool:
    cells = parse_table_row(line)
    return bool(cells) and all(re.fullmatch(r":?-{3,}:?", c) for c in cells)


def render_markdown_article(md_text: str, event_id: str) -> str:
    lines = md_text.splitlines()
    if lines and lines[0].strip().startswith("<!--"):
        lines = lines[1:]

    out: list[str] = []
    i = 0
    n = len(lines)

    while i < n:
        raw = lines[i]
        s = raw.strip()

        if not s or s.startswith("<!--"):
            i += 1
            continue

        if s in {"---", "***", "___"}:
            out.append("<hr />")
            i += 1
            continue

        # Изображение (плюс возможная строка подписи под ним)
        img_m = IMAGE_MD_RE.match(s)
        if img_m:
            alt = html.escape(img_m.group(1), quote=True)
            src = html.escape(safe_url(img_m.group(2), event_id), quote=True)
            cap_html = ""
            if i + 1 < n and lines[i + 1].strip().startswith("*"):
                raw_cap = re.sub(r"\s*—\s*Файл:.*$", "", lines[i + 1].strip(), flags=re.IGNORECASE).strip()
                if raw_cap and not raw_cap.endswith("*"):
                    raw_cap += "*"
                if raw_cap:
                    cap_html = f"<figcaption>{render_inline(raw_cap, event_id)}</figcaption>"
                i += 1
            out.append(
                f'<figure class="article-figure"><img src="{src}" alt="{alt}" loading="lazy" decoding="async" />{cap_html}</figure>'
            )
            i += 1
            continue

        # Заголовки H1..H3
        hm = re.match(r"^(#{1,3})\s+(.+)$", s)
        if hm:
            lvl = len(hm.group(1))
            heading_text = hm.group(2).strip()
            # Пропускаем технический блок «Паспорт события» и следующую сразу за ним таблицу
            if lvl == 2 and heading_text.lower() == "паспорт события":
                i += 1
                while i < n and not lines[i].strip():
                    i += 1
                if i < n and lines[i].strip().startswith("|") and i + 1 < n and is_separator_row(lines[i + 1]):
                    i += 2
                    while i < n and lines[i].strip().startswith("|"):
                        i += 1
                continue
            # Пропускаем раздел «Источники...» целиком до следующего заголовка H2
            if lvl == 2 and heading_text.lower().startswith("источник"):
                i += 1
                while i < n and not re.match(r"^##\s+", lines[i].strip()):
                    i += 1
                continue
            out.append(f"<h{lvl}>{render_inline(heading_text, event_id)}</h{lvl}>")
            i += 1
            continue

        # Цитата-лид
        if s.startswith(">"):
            quote_lines: list[str] = []
            while i < n and lines[i].strip().startswith(">"):
                quote_lines.append(lines[i].strip().lstrip(">").strip())
                i += 1
            out.append(f"<blockquote><p>{render_inline(' '.join(quote_lines), event_id)}</p></blockquote>")
            continue

        # Таблица Markdown
        if s.startswith("|") and i + 1 < n and is_separator_row(lines[i + 1]):
            headers = parse_table_row(s)
            i += 2
            rows: list[list[str]] = []
            while i < n and lines[i].strip().startswith("|"):
                rows.append(parse_table_row(lines[i]))
                i += 1
            ths = "".join(f"<th>{render_inline(h, event_id)}</th>" for h in headers)
            trs = "".join(
                "<tr>" + "".join(f"<td>{render_inline(c, event_id)}</td>" for c in r) + "</tr>"
                for r in rows
            )
            out.append(f'<div class="table-wrap"><table><thead><tr>{ths}</tr></thead><tbody>{trs}</tbody></table></div>')
            continue

        # Ненумерованный список
        if re.match(r"^[-*]\s+", s):
            items: list[str] = []
            while i < n and re.match(r"^[-*]\s+", lines[i].strip()):
                items.append(re.sub(r"^[-*]\s+", "", lines[i].strip()))
                i += 1
            lis = "".join(f"<li>{render_inline(it, event_id)}</li>" for it in items)
            out.append(f"<ul>{lis}</ul>")
            continue

        # Нумерованный список
        if re.match(r"^\d+\.\s+", s):
            items = []
            while i < n and re.match(r"^\d+\.\s+", lines[i].strip()):
                items.append(re.sub(r"^\d+\.\s+", "", lines[i].strip()))
                i += 1
            lis = "".join(f"<li>{render_inline(it, event_id)}</li>" for it in items)
            out.append(f"<ol>{lis}</ol>")
            continue

        # Абзац
        para: list[str] = []
        while i < n:
            cur = lines[i].strip()
            if (
                not cur
                or cur in {"---", "***", "___"}
                or cur.startswith(("#", ">", "|"))
                or IMAGE_MD_RE.match(cur)
                or re.match(r"^[-*]\s+", cur)
                or re.match(r"^\d+\.\s+", cur)
            ):
                break
            para.append(cur)
            i += 1
        if para:
            out.append(f"<p>{render_inline(' '.join(para), event_id)}</p>")

    return "\n".join(out) + "\n"


def convert_image_to_webp(src_path: str, dst_path: str) -> bool:
    os.makedirs(os.path.dirname(dst_path), exist_ok=True)
    if os.path.exists(dst_path) and os.path.getmtime(dst_path) >= os.path.getmtime(src_path):
        return False

    with Image.open(src_path) as img:
        img = ImageOps.exif_transpose(img)
        if img.mode not in ("RGB", "RGBA"):
            img = img.convert("RGB")
        if img.width > MAX_IMG_WIDTH:
            new_h = max(1, round(img.height * (MAX_IMG_WIDTH / img.width)))
            img = img.resize((MAX_IMG_WIDTH, new_h), Image.Resampling.LANCZOS)
        img.save(dst_path, format="WEBP", quality=80, method=4)
    return True


def main() -> None:
    os.makedirs(WEB_DATA_DIR, exist_ok=True)
    os.makedirs(WEB_EVENTS_DIR, exist_ok=True)

    with open(EVENTS_IN_JSON, "r", encoding="utf-8") as f:
        src_root = json.load(f)

    assert os.path.exists(BORDERS_IN_TOPO), "Run scripts/build_borders_topojson.py first"
    shutil.copy2(BORDERS_IN_TOPO, BORDERS_OUT_TOPO)

    exported_events: list[dict[str, Any]] = []
    converted_imgs = 0
    total_imgs = 0
    total_html_bytes = 0

    for ev in src_root["events"]:
        eid = ev["id"]
        cat_id = CATEGORY_MAP.get(ev["category"])
        assert cat_id is not None, f"{eid}: unknown category {ev['category']!r}"

        sum_path = os.path.join(EVENTS_SRC_DIR, eid, "summary.json")
        with open(sum_path, "r", encoding="utf-8") as sf:
            summary = json.load(sf)

        src_title = ev.get("source_article_title") or summary.get("source_article_title") or ""
        src_url = ev.get("source_article_url") or summary.get("source_article_url") or ""
        assert src_url and src_title, f"{eid}: missing AC-30 source"

        # 1. Предрендеринг article.md -> article.html
        md_path = os.path.join(EVENTS_SRC_DIR, eid, "article.md")
        with open(md_path, "r", encoding="utf-8") as f:
            md_text = f.read()
        html_body = render_markdown_article(md_text, eid)
        out_ev_dir = os.path.join(WEB_EVENTS_DIR, eid)
        os.makedirs(out_ev_dir, exist_ok=True)
        out_html_path = os.path.join(out_ev_dir, "article.html")
        with open(out_html_path, "w", encoding="utf-8") as f:
            f.write(html_body)
        total_html_bytes += len(html_body.encode("utf-8"))

        # Извлекаем проверенные alt-подписи из article.md (fallback -> summary.json)
        md_alts: dict[str, str] = {}
        for line in md_text.splitlines():
            m = IMAGE_MD_RE.match(line.strip())
            if m:
                md_alts[os.path.basename(m.group(2).strip())] = m.group(1).strip()

        # 2. Конвертация иллюстраций в WebP
        images_out: list[dict[str, str]] = []
        for im in summary.get("images", []):
            total_imgs += 1
            src_img = os.path.join(EVENTS_SRC_DIR, eid, im["file"])
            webp_rel = to_webp_rel_path(im["file"])
            dst_img = os.path.join(out_ev_dir, webp_rel)
            if convert_image_to_webp(src_img, dst_img):
                converted_imgs += 1
            img_base = os.path.basename(im["file"])
            im_entry: dict[str, str] = {
                "file": f"events/{eid}/{webp_rel}",
                "caption": md_alts.get(img_base) or im.get("caption") or ev["title"],
                "license": im.get("license") or "Wikimedia Commons",
            }
            if im.get("artist"):
                im_entry["artist"] = im["artist"]
            commons_link = im.get("commons_url") or im.get("source_url")
            if commons_link:
                im_entry["commons_url"] = commons_link
            images_out.append(im_entry)

        item: dict[str, Any] = {
            "id": eid,
            "date": ev["date"],
            "title": ev["title"],
            "category": cat_id,
            "location_name": ev["location_name"],
            "region_historical": ev["region_historical"],
            "lat": round(float(ev["lat"]), 5),
            "lon": round(float(ev["lon"]), 5),
            "description": ev["description"],
            "source_title": src_title,
            "source_url": src_url,
            "images_count": len(images_out),
            "article_path": f"events/{eid}/article.html",
        }
        if ev.get("end_date"):
            item["end_date"] = ev["end_date"]
        if ev.get("date_approximate"):
            item["date_approximate"] = True
        if ev.get("location_approximate"):
            item["location_approximate"] = True
        if images_out:
            item["primary_image"] = images_out[0]["file"]

        exported_events.append(item)

    out_payload = {
        "metadata": {
            "count": len(exported_events),
            "range_start": "1919-01-01",
            "range_end": "1939-12-31",
            "categories": list(CATEGORY_MAP.values()),
        },
        "events": exported_events,
    }
    raw_bytes = json.dumps(out_payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    gz_bytes = len(gzip.compress(raw_bytes, compresslevel=9))
    assert gz_bytes <= MAX_EVENTS_GZIP_BYTES, f"events.json exceeds budget: {gz_bytes} B > {MAX_EVENTS_GZIP_BYTES} B"

    with open(EVENTS_OUT_JSON, "wb") as f:
        f.write(raw_bytes)

    print(
        f"EXPORT_OK: events={len(exported_events)}, images={total_imgs} (converted={converted_imgs}), "
        f"events_json_raw={len(raw_bytes)} B, events_json_gzip={gz_bytes} B (budget {MAX_EVENTS_GZIP_BYTES} B), "
        f"articles_html_total={total_html_bytes} B"
    )


if __name__ == "__main__":
    main()
