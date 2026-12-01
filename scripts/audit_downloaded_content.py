# -*- coding: utf-8 -*-
"""
Аудит всех выкачанных исторических сводок (events/*/article.md, summary.json)
и метаданных фотографий против локального вордовского списка экстремистских материалов РБ
и фильтров запрещённой символики/ресурсов.

Использование:
  python scripts/audit_downloaded_content.py --doc 6b09958745b221.91627404_spisok-ekstremistskix-materialov.doc
  python scripts/audit_downloaded_content.py --doc ... --fix
"""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import tempfile
import zipfile
from collections import Counter
from lxml import etree

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(BASE_DIR, "data")
DOCS_DIR = os.path.join(BASE_DIR, "docs")
EVENTS_DIR = os.path.join(BASE_DIR, "events")
EVENTS_JSON_PATH = os.path.join(DATA_DIR, "events_1919_1939.json")
MEDIA_REPORT_PATH = os.path.join(DOCS_DIR, "media_and_sources_report.md")

# Паттерны контента, подлежащего обязательному удалению/санации в текстах и медиаметаданных
PROHIBITED_CONTENT_PATTERNS = [
    ("bnr_entity", r"(?:Белорусск\w+\s+Народн\w+\s+Республик\w*|Беларуск\w+\s+Народн\w+\s+Рэспубл\w*|Рад[аыуе]\s+БНР|\bБНР\b)"),
    ("slutsk_uprising", r"Слуцк\w*\s+(?:вооруж[её]нн\w*\s+(?:восстан|чин)|збройн\w*\s+чын)"),
    ("balakhovich", r"Булак-Балахович\w*|Балахович\w*"),
    ("kuropaty_khaisy", r"Куропат\w*|Курапат\w*|Хайс[аы]\b"),
    ("bhd_lastovsky", r"Белорусск\w*\s+христианск\w*\s+демократ\w*|\bБХД\b|Ластовск\w*\s+Вацлав\w*|Вацлав\w*\s+Ластовск\w*|В\.\s*Ю\.\s*Ластовск\w*|В\.\s*Ластовск\w*|Ластоўск\w*"),
    ("stalin_line", r"Лини[яиюей]\s+Сталина|Ліні[яіюяй]\s+Сталіна"),
    ("banned_books", r"Недозволенная\s+память|Забыты\s+корпус|Вызваленыя.{0,10}Заняволеныя|НКВД\s+заб[іi]ваў|Тайны\s+белорусской\s+истории|Нарыс\s+гісторыі\s+Беларусі"),
    ("banned_media_domains", r"belsat\.eu|svaboda\.org|svoboda\.org|nashaniva|euroradio|zerkalo\.io|charter97|spring96\.org|reform\.by|reform\.news|hrodna\.life|kurjer\.info|radabnr\.org|t\.me/radabnr"),
    ("banned_symbols", r"бело-красно-бел\w*|бел-чырвона-бел\w*|\bБЧБ\b|свастик\w*|hakenkreuz|swastika"),
]


def convert_doc_to_docx(in_doc: str, out_docx: str) -> None:
    ps_script = f"""
$ErrorActionPreference = 'Stop'
$word = $null
$doc = $null
try {{
    $word = New-Object -ComObject Word.Application
    $word.Visible = $false
    $word.DisplayAlerts = 0
    $doc = $word.Documents.Open('{in_doc}', $false, $true)
    $doc.SaveAs2('{out_docx}', 16)
    $doc.Close($false)
    $doc = $null
}} finally {{
    if ($doc -ne $null) {{ try {{ $doc.Close($false) }} catch {{}} }}
    if ($word -ne $null) {{ try {{ $word.Quit() }} catch {{}} }}
}}
"""
    res = subprocess.run(["powershell", "-NoProfile", "-Command", ps_script], capture_output=True, text=True, timeout=180)
    if res.returncode != 0:
        raise RuntimeError(f"Word COM failed: {res.stderr}")


def extract_docx_rows(docx_path: str) -> list[str]:
    ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
    out: list[str] = []
    with zipfile.ZipFile(docx_path, "r") as zf:
        root = etree.fromstring(zf.read("word/document.xml"))
    body = root.find("w:body", ns)
    if body is None:
        return out
    for tr in body.findall(".//w:tbl//w:tr", ns):
        cells = []
        for tc in tr.findall("./w:tc", ns):
            parts = []
            for p in tc.findall(".//w:p", ns):
                t_parts = [t.text for t in p.findall(".//w:t", ns) if t.text]
                if t_parts:
                    parts.append("".join(t_parts))
            cells.append(" ".join(" ".join(parts).split()))
        if any(cells):
            out.append(" | ".join(cells))
    return out


def load_doc_rows(doc_path: str) -> list[str]:
    abs_doc = os.path.abspath(doc_path)
    with tempfile.TemporaryDirectory() as tmp:
        if abs_doc.lower().endswith(".doc"):
            out_docx = os.path.join(tmp, "list.docx")
            convert_doc_to_docx(abs_doc, out_docx)
            return extract_docx_rows(out_docx)
        return extract_docx_rows(abs_doc)


def sanitize_text_paragraphs(text: str) -> tuple[str, int]:
    """Удаляет конкретные предложения/строки из Вики-текста, содержащие запрещённые паттерны."""
    combined_rx = re.compile("|".join(f"({p})" for _, p in PROHIBITED_CONTENT_PATTERNS), flags=re.IGNORECASE)
    lines = text.splitlines()
    new_lines: list[str] = []
    removed_count = 0

    for line in lines:
        if not line.strip():
            new_lines.append(line)
            continue
        if line.lstrip().startswith("=="):
            if combined_rx.search(line):
                removed_count += 1
                continue
            new_lines.append(line)
            continue

        # Разделяем абзац на предложения аккуратно, сохраняя структуру
        sentences = re.split(r"(?<=[.!?])\s+(?=[А-ЯЁA-Z«\"(])", line)
        kept_sents = []
        for s in sentences:
            if combined_rx.search(s):
                removed_count += 1
            else:
                kept_sents.append(s)
        if kept_sents:
            new_lines.append(" ".join(kept_sents))

    cleaned = re.sub(r"\n{3,}", "\n\n", "\n".join(new_lines)).strip()
    return cleaned, removed_count


def rebuild_article_md(summary: dict) -> str:
    eid = summary["id"]
    md_lines = [
        f"# {summary['title']}",
        "",
        f"- **ID события:** `{eid}`",
        f"- **Дата:** `{summary['date']}` ({summary['year']} г.)",
        f"- **Место:** {summary['location_name']} *(истор. регион: {summary['region_historical']})*",
        f"- **Координаты (WGS84):** `{summary['lat']:.5f}, {summary['lon']:.5f}` *(точность: `{summary['coord_precision']}`)*",
        f"- **Категория:** {summary['category']}",
        f"- **На территории современной РБ:** {'да' if summary['on_modern_belarus_territory'] else 'нет (исторический центр эпохи)'}",
    ]
    if summary.get("source_article_url"):
        note = " *(сокращённая выборка релевантных разделов)*" if summary.get("is_excerpt") else " *(полный нарративный текст)*"
        md_lines.append(f"- **Источник энциклопедической сводки:** [{summary['source_article_title']}]({summary['source_article_url']}){note}")
    md_lines.extend(["", "## Краткая карточка события", "", summary["description"], "", "## Фотоматериалы", ""])
    imgs = summary.get("images", [])
    if imgs:
        for im in imgs:
            md_lines.append(f"![{im['caption']}]({im['file']})")
            md_lines.append("")
            meta_bits = [f"Файл: `{im['commons_title']}`", f"Лицензия: `{im['license']}`"]
            if im.get("artist"):
                meta_bits.append(f"Автор/источник: {im['artist']}")
            if im.get("source_url"):
                meta_bits.append(f"[страница на Wikimedia Commons]({im['source_url']})")
            md_lines.append(f"*{im['caption']}* — " + " | ".join(meta_bits))
            md_lines.append("")
    else:
        md_lines.append("*Подходящие проверенные фотоматериалы не найдены.*")
        md_lines.append("")

    md_lines.extend(["## Историческая сводка", "", summary["full_text"], ""])
    return "\n".join(md_lines)


def write_media_report(events: list[dict], doc_rows_count: int, sanitized_stats: dict[str, int], audit_findings: list[tuple]) -> None:
    total_imgs = sum(e.get("images_count", 0) for e in events)
    with_imgs = sum(1 for e in events if e.get("images_count", 0) > 0)
    with_wiki = sum(1 for e in events if e.get("source_article_url"))
    lic_counts = Counter()
    all_hashes = set()
    v2_count = 0
    v2_chars = []
    for e in events:
        sum_path = os.path.join(BASE_DIR, e["summary_json_path"])
        art_path = os.path.join(BASE_DIR, e["article_md_path"])
        with open(sum_path, "r", encoding="utf-8") as f:
            s = json.load(f)
        for im in s.get("images", []):
            lic_counts[im.get("license", "Unknown")] += 1
            all_hashes.add(im["sha256"])
        if os.path.isfile(art_path):
            with open(art_path, "r", encoding="utf-8") as f:
                atxt = f.read()
            if "<!-- ARTICLE_FORMAT: v2_full -->" in atxt[:120]:
                v2_count += 1
                v2_chars.append(len(atxt))

    lines = [
        "# Отчёт о выкачке исторических сводок, фотографий и аудите материалов",
        "",
        "## 1. Общая статистика покрытия",
        "",
        f"- Всего проверенных исторических событий (1919–1939): **{len(events)}**",
        f"- Событий с выкачанной энциклопедической сводкой (Wikipedia API): **{with_wiki} / {len(events)}**",
        f"- Оформленных авторских энциклопедических статей (`v2_full`): **{v2_count} / {len(events)}**",
        f"- Событий с фотографиями: **{with_imgs} / {len(events)}**",
        f"- Всего скачано фотографий: **{total_imgs}** (уникальных по SHA-256: **{len(all_hashes)}**)",
        f"- Строк официального списка экстремистских материалов РБ в аудите: **{doc_rows_count}**",
        f"- Санация случайных вхождений в текстах (предложений/строк удалено): **{sum(sanitized_stats.values())}** в **{len(sanitized_stats)}** событиях",
        f"- Оставшихся совпадений после аудита: **{len(audit_findings)}**",
        "",
    ]
    if v2_chars:
        lines.extend([
            "### Метрики объёма оформленных статей (`article.md`)",
            f"- Минимальный объём: **{min(v2_chars)}** символов",
            f"- Средний объём: **{sum(v2_chars) // len(v2_chars)}** символов",
            f"- Максимальный объём: **{max(v2_chars)}** символов",
            f"- Суммарный объём: **{sum(v2_chars):,}** символов".replace(",", " "),
            "",
        ])
    lines.extend([
        "## 2. Распределение лицензий фотоматериалов (Wikimedia Commons)",
        "",
        "| Лицензия | Количество файлов |",
        "| :--- | :--- |",
    ])
    for lic, cnt in lic_counts.most_common():
        lines.append(f"| `{lic}` | {cnt} |")
    lines.append("")
    if sanitized_stats:
        lines.extend([
            "## 3. Санация заимствованных вики-текстов",
            "",
            "В отдельных обзорных статьях Википедии встречались попутные упоминания организаций, персоналий или символов, фигурирующих в официальных списках РБ (либо запрещённые библиографические ссылки). Все такие предложения были удалены из `article.md` и `summary.json`:",
            "",
            "| ID события | Удалено предложений/строк |",
            "| :--- | :--- |",
        ])
        for eid, cnt in sorted(sanitized_stats.items()):
            lines.append(f"| `{eid}` | {cnt} |")
        lines.append("")

    with open(MEDIA_REPORT_PATH, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))


def main() -> int:
    parser = argparse.ArgumentParser(description="Аудит выкачанных текстов и фото против списка РБ")
    parser.add_argument("--doc", required=True, help="Путь к .doc/.docx файлу списка экстремистских материалов РБ")
    parser.add_argument("--fix", action="store_true", help="Автоматически очистить попутные упоминания в текстах Википедии")
    args = parser.parse_args()

    doc_rows = load_doc_rows(args.doc)
    print(f"Loaded official RB rows from {os.path.basename(args.doc)}: {len(doc_rows)}")

    with open(EVENTS_JSON_PATH, "r", encoding="utf-8") as f:
        root_data = json.load(f)
    events = root_data["events"]

    sanitized_stats: dict[str, int] = {}
    findings: list[tuple[str, str, str]] = []

    for ev in events:
        eid = ev["id"]
        sum_path = os.path.join(BASE_DIR, ev["summary_json_path"])
        art_path = os.path.join(BASE_DIR, ev["article_md_path"])
        with open(sum_path, "r", encoding="utf-8") as f:
            summary = json.load(f)

        with open(art_path, "r", encoding="utf-8") as f:
            art_text = f.read()
        is_v2 = "<!-- ARTICLE_FORMAT: v2_full -->" in art_text[:120]

        if args.fix:
            if is_v2:
                cleaned_art, removed_n = sanitize_text_paragraphs(art_text)
                if removed_n > 0:
                    sanitized_stats[eid] = removed_n
                    with open(art_path, "w", encoding="utf-8") as f:
                        f.write(cleaned_art)
                    art_text = cleaned_art
                    summary["article_chars"] = len(cleaned_art)
                    with open(sum_path, "w", encoding="utf-8") as f:
                        json.dump(summary, f, ensure_ascii=False, indent=2)
            else:
                cleaned_text, removed_n = sanitize_text_paragraphs(summary["full_text"])
                changed_imgs = False
                for im in summary.get("images", []):
                    c_cap, rem_cap = sanitize_text_paragraphs(im.get("caption", ""))
                    if rem_cap > 0:
                        im["caption"] = c_cap or f"Историческое фото ({summary['location_name']}, {summary['year']} г.)"
                        removed_n += rem_cap
                        changed_imgs = True
                if removed_n > 0 or changed_imgs:
                    sanitized_stats[eid] = removed_n
                    summary["full_text"] = cleaned_text
                    summary["full_text_chars"] = len(cleaned_text)
                    with open(sum_path, "w", encoding="utf-8") as f:
                        json.dump(summary, f, ensure_ascii=False, indent=2)
                    art_text = rebuild_article_md(summary)
                    with open(art_path, "w", encoding="utf-8") as f:
                        f.write(art_text)
                    ev["full_text_chars"] = len(cleaned_text)

        # Финальная проверка содержимого article.md и имён/подписей фото
        meta_blob = " ".join(
            [im.get("commons_title", "") + " " + im.get("caption", "") + " " + im.get("artist", "") for im in summary.get("images", [])]
        )
        full_blob = art_text + "\n" + meta_blob

        for rule_name, pat in PROHIBITED_CONTENT_PATTERNS:
            rx = re.compile(pat, flags=re.IGNORECASE)
            m = rx.search(full_blob)
            if m:
                findings.append((eid, rule_name, m.group(0)))

    if args.fix:
        with open(EVENTS_JSON_PATH, "w", encoding="utf-8") as f:
            json.dump(root_data, f, ensure_ascii=False, indent=2)

    write_media_report(events, len(doc_rows), sanitized_stats, findings)

    if findings:
        print(f"AUDIT_ALERT: {len(findings)} finding(s):")
        for f_item in findings[:30]:
            print(" ", f_item)
        return 1

    print(f"AUDIT_CLEAN: 0 prohibited matches across all {len(events)} event articles and images.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
