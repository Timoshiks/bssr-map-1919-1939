# -*- coding: utf-8 -*-
"""
Программный аудит инвариантов и сверка чисел/дат для всех 127 статей events/<EV-ID>/article.md
с первичными данными (summary.json, raw_wiki_text, borders_1919_1939.json).
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
from typing import Any

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(BASE_DIR, "data")
EVENTS_DIR = os.path.join(BASE_DIR, "events")
EVENTS_JSON_PATH = os.path.join(DATA_DIR, "events_1919_1939.json")
BORDERS_JSON_PATH = os.path.join(DATA_DIR, "borders_1919_1939.json")
DEFAULT_FLAGS_OUT = (
    r"C:\Users\negui\.gemini\antigravity\brain\c68c0ab4-2603-4285-b051-6d26d92a2743\scratch\precheck_flags.json"
)

MARKER = "<!-- ARTICLE_FORMAT: v2_full -->"


def extract_passport_block(text: str) -> str:
    m = re.search(r"## Паспорт события\s*\n(.*?)(?:\n## |\n!\[)", text, flags=re.DOTALL)
    return m.group(1) if m else ""


def extract_footer_block(text: str) -> str:
    m = re.search(r"## Источники и атрибуция\s*\n(.*)", text, flags=re.DOTALL)
    return m.group(1) if m else ""


def normalize_num(s: str) -> str:
    return re.sub(r"[\s\u00a0]+", "", s).replace(",", ".").lower()


def audit_all(strict: bool = False) -> tuple[dict[str, Any], int]:
    with open(EVENTS_JSON_PATH, "r", encoding="utf-8") as f:
        events = json.load(f)["events"]
    with open(BORDERS_JSON_PATH, "r", encoding="utf-8") as f:
        borders = json.load(f)["stages"]

    borders_blob = json.dumps(borders, ensure_ascii=False)
    borders_years = set(re.findall(r"\b(?:18\d\d|19\d\d|20\d\d)\b", borders_blob))
    borders_nums = set(normalize_num(x) for x in re.findall(r"\b\d[\d\s\u00a0.,]{1,12}\d\b", borders_blob))

    flags: dict[str, Any] = {}
    hard_errors_total = 0

    for ev in events:
        eid = ev["id"]
        art_path = os.path.join(EVENTS_DIR, eid, "article.md")
        sum_path = os.path.join(EVENTS_DIR, eid, "summary.json")

        with open(art_path, "r", encoding="utf-8") as f:
            art_text = f.read()
        with open(sum_path, "r", encoding="utf-8") as f:
            s = json.load(f)

        hard_errors: list[str] = []
        warnings: list[str] = []

        # 1. Маркер и отсутствие вики-разметки
        first_line = art_text.splitlines()[0].strip() if art_text.splitlines() else ""
        if first_line != MARKER:
            hard_errors.append(f"First line is not {MARKER}: {first_line!r}")
        if re.search(r"(?m)^==+", art_text):
            hard_errors.append("Found raw Wikipedia heading '^=='")

        # 2. Проверка паспорта
        passport = extract_passport_block(art_text)
        if not passport:
            hard_errors.append("Missing '## Паспорт события' table")
        else:
            if eid not in passport:
                hard_errors.append(f"Passport missing ID {eid}")
            if s["date"] not in passport:
                hard_errors.append(f"Passport missing date {s['date']}")
            if str(s["year"]) not in passport:
                hard_errors.append(f"Passport missing year {s['year']}")
            lat_4 = f"{s['lat']:.4f}"
            lon_4 = f"{s['lon']:.4f}"
            if lat_4 not in passport or lon_4 not in passport:
                hard_errors.append(f"Passport missing coords {lat_4}, {lon_4}")
            if s["coord_precision"] not in passport:
                hard_errors.append(f"Passport missing coord_precision {s['coord_precision']}")
            if s["category"] not in passport:
                hard_errors.append(f"Passport missing category {s['category']}")
            expected_rb = "да" if s["on_modern_belarus_territory"] else "нет"
            if not re.search(rf"На территории современной РБ[^\n]*\|\s*{expected_rb}\b", passport, re.IGNORECASE):
                hard_errors.append(f"Passport modern RB mismatch (expected '{expected_rb}')")

        # 3. Проверка изображений, имён файлов и лицензий
        embedded_imgs = re.findall(r"\]\((images/[^)]+)\)", art_text)
        expected_imgs = s.get("images", [])
        expected_files = [im["file"] for im in expected_imgs]

        if not embedded_imgs:
            hard_errors.append("No embedded local images found")
        for rel_img in embedded_imgs:
            abs_img = os.path.join(EVENTS_DIR, eid, rel_img)
            if not os.path.isfile(abs_img):
                hard_errors.append(f"Embedded image missing on disk: {rel_img}")
            if rel_img not in expected_files:
                hard_errors.append(f"Embedded image not in summary.json: {rel_img}")

        for im in expected_imgs:
            if im["file"] not in embedded_imgs:
                warnings.append(f"Summary image {im['file']} is not embedded in article.md")
            ct = im["commons_title"]
            if ct not in art_text:
                hard_errors.append(f"Missing commons_title citation: {ct}")
            lic = im["license"]
            if lic not in art_text:
                hard_errors.append(f"Missing image license citation: {lic}")

        # Проверка согласованности лицензии в подвале (нет ложного 'все фото Public domain', если есть CC)
        footer = extract_footer_block(art_text)
        has_cc = any("cc" in (im.get("license", "").lower()) for im in expected_imgs)
        if has_cc and re.search(r"(?:все\s+иллюстрации|фотографии)\s+находятся\s+в\s+общественном\s+достоянии", footer, re.IGNORECASE):
            warnings.append("Footer claims all images are Public domain despite CC-licensed image(s) in summary.json")

        # 4. Проверка URL источника
        src_url = s.get("source_article_url", "")
        if src_url and src_url not in art_text:
            hard_errors.append(f"Missing source_article_url: {src_url}")

        # 5. Детектор неподтверждённых годов и крупных чисел
        # Исключаем URL, координаты, ID (EV-YYYY-NN, BR-YYYY-NN), File:..., и шаблонную ссылку на 1919-1939
        art_clean = re.sub(r"https?://\S+", " ", art_text)
        art_clean = re.sub(r"File:[^\n`]+", " ", art_clean)
        art_clean = re.sub(r"\b(?:EV|BR)-\d{4}-\d{2}\b", " ", art_clean)
        art_clean = re.sub(r"\d{2}\.\d{3,5}", " ", art_clean)
        art_clean = re.sub(r"1919[–-]1939", " ", art_clean)

        source_corpus = " ".join([
            s.get("raw_wiki_text") or s.get("full_text") or "",
            s.get("description", ""),
            s.get("title", ""),
            s.get("region_historical", ""),
            str(s.get("year", "")),
            borders_blob,
        ])
        source_years = set(re.findall(r"\b(?:18\d\d|19\d\d|20\d\d)\b", source_corpus)) | borders_years
        source_nums = set(normalize_num(x) for x in re.findall(r"\b\d[\d\s\u00a0.,]{1,12}\d\b", source_corpus)) | borders_nums

        art_years = sorted(set(re.findall(r"\b(?:18\d\d|19\d\d|20\d\d)\b", art_clean)))
        uncorroborated_years = [y for y in art_years if y not in source_years and y not in ("1919", "1939")]

        # Числа >= 100 (не годы и не номера фото/ссылок)
        raw_nums = re.findall(r"(?<![.\d])\b\d{3,}(?:[\s\u00a0]\d{3})*(?:[.,]\d+)?\b(?![.\d])", art_clean)
        uncorroborated_nums = []
        seen_n = set()
        for rn in raw_nums:
            nn = normalize_num(rn)
            if nn in seen_n or nn in source_years or nn in ("1919", "1939"):
                continue
            if re.fullmatch(r"(?:18|19|20)\d\d", nn):
                continue
            if nn not in source_nums and nn not in source_corpus.replace(" ", ""):
                seen_n.add(nn)
                uncorroborated_nums.append(rn.strip())

        if uncorroborated_years:
            warnings.append(f"Uncorroborated years (not in raw_wiki_text/borders): {uncorroborated_years}")
        if uncorroborated_nums:
            warnings.append(f"Uncorroborated numbers (not in raw_wiki_text/borders): {uncorroborated_nums[:15]}")

        hard_errors_total += len(hard_errors)
        flags[eid] = {
            "hard_errors": hard_errors,
            "warnings": warnings,
            "uncorroborated_years": uncorroborated_years,
            "uncorroborated_nums": uncorroborated_nums[:20],
            "article_chars": len(art_text),
        }

    return flags, hard_errors_total


def main() -> int:
    parser = argparse.ArgumentParser(description="Программный аудит инвариантов и чисел в статьях 1919–1939")
    parser.add_argument("--out", default=DEFAULT_FLAGS_OUT, help="Путь для сохранения precheck_flags.json")
    parser.add_argument("--strict", action="store_true", help="Вернуть ненулевой код при наличии hard_errors")
    args = parser.parse_args()

    flags, hard_total = audit_all(strict=args.strict)
    os.makedirs(os.path.dirname(args.out), exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(flags, f, ensure_ascii=False, indent=2)

    with_hard = [k for k, v in flags.items() if v["hard_errors"]]
    with_warn = [k for k, v in flags.items() if v["warnings"]]
    print(f"PRECHECK_DONE: events={len(flags)}, hard_error_events={len(with_hard)} (total={hard_total}), warning_events={len(with_warn)}")
    for eid in with_hard[:15]:
        print(f"  HARD [{eid}]: {flags[eid]['hard_errors']}")
    if args.strict and hard_total > 0:
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
