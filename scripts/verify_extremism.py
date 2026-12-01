# -*- coding: utf-8 -*-
"""
Автономный CLI-скрипт для повторной сверки data/events_1919_1939.json
с актуальными официальными списками Министерства информации Республики Беларусь.

Примеры использования:
  python scripts/verify_extremism.py --doc 6b09958745b221.91627404_spisok-ekstremistskix-materialov.doc
  python scripts/verify_extremism.py --live
  python scripts/verify_extremism.py --index path/to/official_lists_index.json
"""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import tempfile
import urllib.parse
import urllib.request
import zipfile
from lxml import etree

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_EVENTS_PATH = os.path.join(BASE_DIR, "data", "events_1919_1939.json")

MININFORM_EXTREMIST_PAGE = "https://mininform.gov.by/ru/respublikanskiy-spisok-ekstremistskikh-materialov-ru/"
MININFORM_BOOKS_PAGE = "https://mininform.gov.by/ru/spisok-pechatnykh-izdaniy-soderzhashchikh-informatsionnye-soobshcheniya-i-ili-ru/"
HEADERS = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"}

HISTORICAL_CHECK_PATTERNS = [
    ("bnr_rada", r"\bбнр\b|рада\s+бнр|белорусск\w*\s+народн\w*\s+республик|беларуск\w*\s+народн\w*\s+рэспубл", None),
    ("slutsk_uprising", r"слуцк\w*\s+(?:вооруж[её]нн\w*\s+восстан|вооруж[её]нн\w*\s+чин|збройн\w*\s+чын)", None),
    ("balakhovich", r"булак-балахович|балахович", None),
    ("kuropaty_khaisy", r"куропат|курапат|хайсы|ночь\s+расстрелянных\s+поэтов", None),
    ("bhd_lastovsky", r"\bбхд\b|белорусск\w*\s+христианск\w*\s+демократ|ластовск", None),
    ("polish_corps_bobruisk", r"польск\w*\s+(?:корпус|гарнизон|войск)\w*\s+(?:на\s+)?бобруй", None),
    ("stalin_line_ur", r"укрепрайон", r"лінія\s+сталіна|линия\s+сталина"),
    ("prewar_border_kop", r"корпус\w*\s+охран\w*\s+погранич|\bkop\b", r"савецка-польскага\s+кардона|войска\s+польска\s+на\s+тэрыторыі\s+беларусі"),
    ("brest_1939_guderian", r"демаркация\s+1939|передача\s+бреста.*вермахт", r"гейнца\s+гудериана|польска-беларускае\s+памежжа\s+1939"),
]


def fetch_html(url: str) -> str:
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=20) as resp:
        return resp.read().decode("utf-8", errors="replace")


def find_doc_links(html: str, exts: tuple[str, ...]) -> list[str]:
    hrefs = re.findall(r'href=["\']([^"\']+)["\']', html, flags=re.IGNORECASE)
    return [h for h in hrefs if any(h.lower().endswith(e) for e in exts)]


def to_absolute_encoded_url(href: str, base: str = "https://mininform.gov.by") -> str:
    parsed = urllib.parse.urlsplit(href if href.startswith("http") else urllib.parse.urljoin(base, href))
    encoded_path = urllib.parse.quote(urllib.parse.unquote(parsed.path), safe="/")
    return urllib.parse.urlunsplit((parsed.scheme, parsed.netloc, encoded_path, parsed.query, parsed.fragment))


def download_file(url: str, dest: str) -> None:
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=60) as resp, open(dest, "wb") as f:
        f.write(resp.read())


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
        raise RuntimeError(f"Word COM error: {res.stderr}")


def extract_docx_rows(docx_path: str) -> list[list[str]]:
    ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
    rows_out: list[list[str]] = []
    with zipfile.ZipFile(docx_path, "r") as zf:
        root = etree.fromstring(zf.read("word/document.xml"))
    body = root.find("w:body", ns)
    if body is None:
        return rows_out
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
            rows_out.append(cells)
    return rows_out


def load_live_lists() -> tuple[list[str], list[str]]:
    with tempfile.TemporaryDirectory() as tmp:
        ext_links = find_doc_links(fetch_html(MININFORM_EXTREMIST_PAGE), (".doc", ".docx"))
        books_links = find_doc_links(fetch_html(MININFORM_BOOKS_PAGE), (".docx", ".doc"))
        if not ext_links or not books_links:
            raise RuntimeError("Не удалось найти ссылки на списки на mininform.gov.by")

        ext_url = to_absolute_encoded_url(ext_links[0])
        books_url = to_absolute_encoded_url(books_links[0])

        ext_raw = os.path.join(tmp, "ext.doc" if ext_url.lower().endswith(".doc") else "ext.docx")
        ext_docx = os.path.join(tmp, "ext.docx")
        books_docx = os.path.join(tmp, "books.docx")

        download_file(ext_url, ext_raw)
        download_file(books_url, books_docx)

        if ext_raw != ext_docx:
            convert_doc_to_docx(ext_raw, ext_docx)

        ext_texts = [" | ".join(r) for r in extract_docx_rows(ext_docx)]
        book_texts = [" | ".join(r) for r in extract_docx_rows(books_docx)]
        return ext_texts, book_texts


def load_local_doc(doc_path: str) -> tuple[list[str], list[str]]:
    abs_doc = os.path.abspath(doc_path)
    if not os.path.exists(abs_doc):
        raise FileNotFoundError(f"Файл не найден: {abs_doc}")
    with tempfile.TemporaryDirectory() as tmp:
        if abs_doc.lower().endswith(".doc"):
            out_docx = os.path.join(tmp, "local.docx")
            convert_doc_to_docx(abs_doc, out_docx)
            rows = extract_docx_rows(out_docx)
        else:
            rows = extract_docx_rows(abs_doc)
    return [" | ".join(r) for r in rows], []


def main() -> int:
    parser = argparse.ArgumentParser(description="Сверка событий 1919–1939 со списками Мининформа РБ")
    parser.add_argument("--events", default=DEFAULT_EVENTS_PATH, help="Путь к JSON-файлу событий")
    parser.add_argument("--doc", help="Путь к локальному .doc/.docx файлу списка экстремистских материалов")
    parser.add_argument("--index", help="Путь к предварительно разобранному official_lists_index.json")
    parser.add_argument("--live", action="store_true", help="Скачать актуальные списки с mininform.gov.by")
    args = parser.parse_args()

    if not args.live and not args.index and not args.doc:
        parser.error("Укажите --doc <path>, --live или --index <path>")

    with open(args.events, "r", encoding="utf-8") as f:
        data = json.load(f)
    events = data.get("events", [])

    if args.doc:
        ext_texts, book_texts = load_local_doc(args.doc)
    elif args.index:
        with open(args.index, "r", encoding="utf-8") as f:
            idx = json.load(f)
        ext_texts = [" | ".join(r) for r in idx.get("extremist_rows", [])]
        book_texts = [" | ".join(r) for r in idx.get("harmful_books_rows", [])]
    else:
        ext_texts, book_texts = load_live_lists()

    all_official_texts = ext_texts + book_texts
    print(f"Loaded official entries: extremist={len(ext_texts)}, harmful_books={len(book_texts)}")
    print(f"Checking {len(events)} historical events...")

    flagged = []
    for ev in events:
        blob = " ".join([
            ev.get("title", ""),
            ev.get("description", ""),
            ev.get("location_name", ""),
            " ".join(ev.get("tags", [])),
        ])
        for rule_name, ev_pat, off_pat in HISTORICAL_CHECK_PATTERNS:
            rx_ev = re.compile(ev_pat, flags=re.IGNORECASE)
            if rx_ev.search(blob):
                rx_off = re.compile(off_pat or ev_pat, flags=re.IGNORECASE)
                official_hits = sum(1 for t in all_official_texts if rx_off.search(t))
                if official_hits > 0 or rule_name == "bnr_rada":
                    flagged.append((ev["id"], ev["date"], rule_name, official_hits))

    if flagged:
        print(f"ALERT: found {len(flagged)} matching event(s):")
        for item in flagged:
            print(" ", item)
        return 1

    print("CLEAN: 0 matches found against RB official extremist/harmful-books lists.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
