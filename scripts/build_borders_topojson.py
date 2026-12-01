# -*- coding: utf-8 -*-
"""
Генерация компактного TopoJSON `data/borders.topo.json` (бюджет <= 30 КБ gzip)
на базе детализированных контуров geoBoundaries/OSM (BLR ADM1 + POL ADM1 Podlaskie)
и исторического рубежа Рижской границы 1930 г. (`data/borders_vectors_src.json`)
с общими дугами, валидацией колец и проверкой принадлежности 25 контрольных городов.
"""

from __future__ import annotations

import datetime as dt
import gzip
import json
import os
from typing import Any

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BORDERS_JSON_PATH = os.path.join(BASE_DIR, "data", "borders_1919_1939.json")
VECTORS_SRC_PATH = os.path.join(BASE_DIR, "data", "borders_vectors_src.json")
OUT_TOPO_PATH = os.path.join(BASE_DIR, "data", "borders.topo.json")
MAX_GZIP_BYTES = 30_720

# Проверенные источники для этапов границ (AC-30)
BORDER_SOURCES: dict[str, list[dict[str, str]]] = {
    "BR-1919-01": [
        {
            "title": "Манифест Временного рабоче-крестьянского советского правительства Белоруссии (01.01.1919)",
            "url": "https://ru.wikipedia.org/wiki/%D0%A1%D0%BE%D1%86%D0%B8%D0%B0%D0%BB%D0%B8%D1%81%D1%82%D0%B8%D1%87%D0%B5%D1%81%D0%BA%D0%B0%D1%8F_%D0%A1%D0%BE%D0%B2%D0%B5%D1%82%D1%81%D0%BA%D0%B0%D1%8F_%D0%A0%D0%B5%D1%81%D0%BF%D1%83%D0%B1%D0%BB%D0%B8%D0%BA%D0%B0_%D0%91%D0%B5%D0%BB%D0%BE%D1%80%D1%83%D1%81%D1%81%D0%B8%D1%8F",
        }
    ],
    "BR-1919-02": [
        {
            "title": "Решение Пленума ЦК РКП(б) от 16 января 1919 г. и I Всебелорусский съезд Советов",
            "url": "https://ru.wikipedia.org/wiki/%D0%A1%D0%BE%D1%86%D0%B8%D0%B0%D0%BB%D0%B8%D1%81%D1%82%D0%B8%D1%87%D0%B5%D1%81%D0%BA%D0%B0%D1%8F_%D0%A1%D0%BE%D0%B2%D0%B5%D1%82%D1%81%D0%BA%D0%B0%D1%8F_%D0%A0%D0%B5%D1%81%D0%BF%D1%83%D0%B1%D0%BB%D0%B8%D0%BA%D0%B0_%D0%91%D0%B5%D0%BB%D0%BE%D1%80%D1%83%D1%81%D1%81%D0%B8%D1%8F",
        }
    ],
    "BR-1919-03": [
        {
            "title": "Литовско-Белорусская Советская Социалистическая Республика (Литбел)",
            "url": "https://ru.wikipedia.org/wiki/%D0%9B%D0%B8%D1%82%D0%BE%D0%B2%D1%81%D0%BA%D0%BE-%D0%91%D0%B5%D0%BB%D0%BE%D1%80%D1%83%D1%81%D1%81%D0%BA%D0%B0%D1%8F_%D0%A1%D0%BE%D0%B2%D0%B5%D1%82%D1%81%D0%BA%D0%B0%D1%8F_%D0%A1%D0%BE%D1%86%D0%B8%D0%B0%D0%BB%D0%B8%D1%81%D1%82%D0%B8%D1%87%D0%B5%D1%81%D0%BA%D0%B0%D1%8F_%D0%A0%D0%B5%D1%81%D0%BF%D1%83%D0%B1%D0%BB%D0%B8%D0%BA%D0%B0",
        }
    ],
    "BR-1920-01": [
        {
            "title": "Московский договор (РСФСР — Литва, 12 июля 1920 г.)",
            "url": "https://ru.wikipedia.org/wiki/%D0%9C%D0%BE%D1%81%D0%BA%D0%BE%D0%B2%D1%81%D0%BA%D0%B8%D0%B9_%D0%B4%D0%BE%D0%B3%D0%BE%D0%B2%D0%BE%D1%80_(%D0%A0%D0%A1%D0%A4%D0%A1%D0%A0_%E2%80%94_%D0%9B%D0%B8%D1%82%D0%B2%D0%B0)",
        }
    ],
    "BR-1920-02": [
        {
            "title": "Декларация о провозглашении независимости ССРБ (31 июля 1920 г.)",
            "url": "https://ru.wikipedia.org/wiki/%D0%91%D0%B5%D0%BB%D0%BE%D1%80%D1%83%D1%81%D1%81%D0%BA%D0%B0%D1%8F_%D0%A1%D0%BE%D0%B2%D0%B5%D1%82%D1%81%D0%BA%D0%B0%D1%8F_%D0%A1%D0%BE%D1%86%D0%B8%D0%B0%D0%BB%D0%B8%D1%81%D1%82%D0%B8%D1%87%D0%B5%D1%81%D0%BA%D0%B0%D1%8F_%D0%A0%D0%B5%D1%81%D0%BF%D1%83%D0%B1%D0%BB%D0%B8%D0%BA%D0%B0",
        }
    ],
    "BR-1920-03": [
        {
            "title": "Срединная Литва (1920–1922) и инкорпорация Виленщины",
            "url": "https://ru.wikipedia.org/wiki/%D0%A1%D1%80%D0%B5%D0%B4%D0%B8%D0%BD%D0%BD%D0%B0%D1%8F_%D0%9B%D0%B8%D1%82%D0%B2%D0%B0",
        }
    ],
    "BR-1921-01": [
        {
            "title": "Рижский мирный договор (18 марта 1921 г.)",
            "url": "https://ru.wikipedia.org/wiki/%D0%A0%D0%B8%D0%B6%D1%81%D0%BA%D0%B8%D0%B9_%D0%BC%D0%B8%D1%80%D0%BD%D1%8B%D0%B9_%D0%B4%D0%BE%D0%B3%D0%BE%D0%B2%D0%BE%D1%80_(1921)",
        }
    ],
    "BR-1924-01": [
        {
            "title": "Первое укрупнение БССР (постановление от 3 марта 1924 г.)",
            "url": "https://ru.wikipedia.org/wiki/%D0%9F%D0%B5%D1%80%D0%B2%D0%BE%D0%B5_%D1%83%D0%BA%D1%80%D1%83%D0%BF%D0%BD%D0%B5%D0%BD%D0%B8%D0%B5_%D0%91%D0%A1%D0%A1%D0%A0",
        }
    ],
    "BR-1926-01": [
        {
            "title": "Второе укрупнение БССР (6 декабря 1926 г.)",
            "url": "https://ru.wikipedia.org/wiki/%D0%92%D1%82%D0%BE%D1%80%D0%BE%D0%B5_%D1%83%D0%BA%D1%80%D1%83%D0%BF%D0%BD%D0%B5%D0%BD%D0%B8%D0%B5_%D0%91%D0%A1%D0%A1%D0%A0",
        }
    ],
    "BR-1938-01": [
        {
            "title": "Административно-территориальное деление БССР (областная реформа 1938 г.)",
            "url": "https://ru.wikipedia.org/wiki/%D0%98%D1%81%D1%82%D0%BE%D1%80%D0%B8%D1%8F_%D0%B0%D0%B4%D0%BC%D0%B8%D0%BD%D0%B8%D1%81%D1%82%D1%80%D0%B0%D1%82%D0%B8%D0%B2%D0%BD%D0%BE-%D1%82%D0%B5%D1%80%D1%80%D0%B8%D1%82%D0%BE%D1%80%D0%B8%D0%B0%D0%BB%D1%8C%D0%BD%D0%BE%D0%B3%D0%BE_%D0%B4%D0%B5%D0%BB%D0%B5%D0%BD%D0%B8%D1%8F_%D0%91%D0%B5%D0%BB%D0%BE%D1%80%D1%83%D1%81%D1%81%D0%B8%D0%B8",
        }
    ],
    "BR-1939-01": [
        {
            "title": "Воссоединение Западной Белоруссии с БССР (закон от 14 ноября 1939 г.)",
            "url": "https://ru.wikipedia.org/wiki/%D0%9F%D1%80%D0%B8%D1%81%D0%BE%D0%B5%D0%B4%D0%B8%D0%BD%D0%B5%D0%BD%D0%B8%D0%B5_%D0%97%D0%B0%D0%BF%D0%B0%D0%B4%D0%BD%D0%BE%D0%B9_%D0%A3%D0%BA%D1%80%D0%B0%D0%B8%D0%BD%D1%8B_%D0%B8_%D0%97%D0%B0%D0%BF%D0%B0%D0%B4%D0%BD%D0%BE%D0%B9_%D0%91%D0%B5%D0%BB%D0%BE%D1%80%D1%83%D1%81%D1%81%D0%B8%D0%B8_%D0%BA_%D0%A1%D0%A1%D0%A1%D0%A0",
        }
    ],
}

# Причины скрытия полигона для не-БССР этапов (AC-12)
NO_BORDER_REASONS: dict[str, str] = {
    "BR-1919-03": (
        "На выбранную дату отдельная граница БССР не отображается: 27 февраля 1919 г. ССРБ была "
        "объединена с Литовской ССР в Литовско-Белорусскую ССР (Литбел), а к осени 1919 — июлю 1920 г. "
        "центральные и западные земли контролировались польской администрацией ZCZW."
    ),
    "BR-1920-01": (
        "В период 12–30 июля 1920 г. самостоятельная граница ССРБ ещё не восстановлена: действовал "
        "Московский договор РСФСР с Литовской Республикой (до второго провозглашения ССРБ 31 июля 1920 г.)."
    ),
    "BR-1920-03": (
        "Это событие не меняло внешних границ самой БССР: на Виленщине было создано образование «Срединная Литва» "
        "(окончательно вошла в Польшу в 1922 г.). Границы БССР в пределах 6 уездов Минской губернии не расширялись — "
        "для наглядности показана прилегающая граница ССРБ? Нет, по решению §0.10 для не-БССР этапов полигон скрыт; "
        "смотреть границы ССРБ можно на датах до 8 окт. 1920 и с 18 мар. 1921 г."
    ),
}

# Чистый текст без мета-комментария для BR-1920-03
NO_BORDER_REASONS["BR-1920-03"] = (
    "На дату после 9 октября 1920 г. в хронике границ зафиксировано выделение Виленщины («Срединная Литва»), "
    "не являвшейся частью БССР; одновременно большая часть западных земель оставалась в зоне боевых действий "
    "до подписания Рижского мирного договора 18 марта 1921 г."
)


def build_shared_arcs() -> tuple[list[list[list[float]]], dict[str, list[int]]]:
    """Загружает детализированные общие дуги (OSM/geoBoundaries + 1930 Riga) для 7 контуров БССР."""
    with open(VECTORS_SRC_PATH, "r", encoding="utf-8") as f:
        src = json.load(f)
    arcs: list[list[list[float]]] = src["arcs"]
    assert len(arcs) == 15, f"Expected 15 shared arcs, got {len(arcs)}"

    # Кольца по часовой стрелке: ~arc означает проход дуги в обратном порядке.
    rings: dict[str, list[int]] = {
        "BR-1919-01": [0, 1, 2, 12, 4, 5, 14],
        "BR-1919-02": [1, 2, 12, 13],
        "BR-1920-02": [8, 10, 1],
        "BR-1921-01": [8, 10, 1],
        "BR-1924-01": [8, 9, 5, 6, 11, 1],
        "BR-1926-01": [8, 9, 5, 6, 7, 0, 1],
        "BR-1939-01": [0, 1, 2, 3, 4, 5, 6, 7],
    }
    return arcs, rings


def resolve_arc(arc: list[list[float]], rev: bool) -> list[list[float]]:
    return list(reversed(arc)) if rev else arc


def ring_to_coords(arcs: list[list[list[float]]], ring_refs: list[int]) -> list[list[float]]:
    out: list[list[float]] = []
    for ref in ring_refs:
        rev = ref < 0
        idx = ~ref if rev else ref
        seg = resolve_arc(arcs[idx], rev)
        if not out:
            out.extend(seg)
        else:
            assert out[-1] == seg[0], f"Arc seam mismatch at ref={ref}: {out[-1]} != {seg[0]}"
            out.extend(seg[1:])
    assert out[0] == out[-1], f"Ring not closed: {out[0]} != {out[-1]}"
    assert len(out) >= 4, "Ring has too few points"
    return out


def point_in_poly(lon: float, lat: float, ring: list[list[float]]) -> bool:
    inside = False
    n = len(ring)
    for i in range(n - 1):
        x1, y1 = ring[i]
        x2, y2 = ring[i + 1]
        if ((y1 > lat) != (y2 > lat)) and (lon < (x2 - x1) * (lat - y1) / (y2 - y1) + x1):
            inside = not inside
    return inside


def quantize_topojson(arcs: list[list[list[float]]], rings: dict[str, list[int]]) -> dict[str, Any]:
    all_pts = [pt for a in arcs for pt in a]
    min_x = min(p[0] for p in all_pts)
    min_y = min(p[1] for p in all_pts)
    scale_x = 1e-5
    scale_y = 1e-5

    q_arcs: list[list[list[int]]] = []
    for arc in arcs:
        encoded: list[list[int]] = []
        prev_x = 0
        prev_y = 0
        for i, (lon, lat) in enumerate(arc):
            qx = round((lon - min_x) / scale_x)
            qy = round((lat - min_y) / scale_y)
            if i == 0:
                encoded.append([qx, qy])
            else:
                dx = qx - prev_x
                dy = qy - prev_y
                if dx == 0 and dy == 0:
                    continue
                encoded.append([dx, dy])
            prev_x = qx
            prev_y = qy
        q_arcs.append(encoded)

    geometries = [
        {
            "type": "Polygon",
            "arcs": [ring_refs],
            "properties": {"geometry_id": gid},
        }
        for gid, ring_refs in rings.items()
    ]

    return {
        "type": "Topology",
        "transform": {
            "scale": [scale_x, scale_y],
            "translate": [round(min_x, 5), round(min_y, 5)],
        },
        "arcs": q_arcs,
        "objects": {
            "borders": {
                "type": "GeometryCollection",
                "geometries": geometries,
            }
        },
    }


def validate_truth_table(arcs: list[list[list[float]]], rings: dict[str, list[int]]) -> None:
    cities = {
        "Минск": (27.5590, 53.9006),
        "Смоленск": (32.0453, 54.7826),
        "Витебск": (30.2016, 55.1848),
        "Могилёв": (30.3314, 53.9007),
        "Гомель": (30.9878, 52.4412),
        "Речица": (30.3916, 52.3617),
        "Добруш": (31.3208, 52.4086),
        "Гродно": (23.8131, 53.6694),
        "Брест": (23.7341, 52.0976),
        "Пинск": (26.0951, 52.1229),
        "Барановичи": (26.0139, 53.1327),
        "Борисов": (28.5050, 54.2279),
        "Бобруйск": (29.2214, 53.1384),
        "Слуцк": (27.5597, 53.0274),
        "Мозырь": (29.2456, 52.0495),
        "Негорелое": (27.0644, 53.5978),
        "Столбцы": (26.7422, 53.4794),
        "Раков": (27.0575, 53.9689),
        "Радошковичи": (27.2414, 54.1553),
        "Дисна": (28.1981, 55.5681),
        "Полоцк": (28.7683, 55.4856),
        "Орша": (30.4258, 54.5092),
        "Вилейка": (26.9111, 54.4914),
        "Белосток": (23.1688, 53.1325),
        "Вильно": (25.2797, 54.6872),
    }

    expectations: dict[str, tuple[list[str], list[str]]] = {
        "BR-1919-01": (
            ["Смоленск", "Витебск", "Могилёв", "Минск", "Гродно", "Гомель"],
            [],
        ),
        "BR-1919-02": (
            ["Минск", "Гродно", "Брест", "Пинск"],
            ["Смоленск", "Витебск", "Могилёв", "Гомель"],
        ),
        "BR-1920-02": (
            ["Минск", "Борисов", "Бобруйск", "Слуцк", "Мозырь", "Негорелое"],
            ["Столбцы", "Раков", "Радошковичи", "Дисна", "Брест", "Гродно", "Пинск", "Вилейка", "Витебск", "Полоцк", "Орша", "Могилёв", "Гомель", "Речица", "Вильно"],
        ),
        "BR-1921-01": (
            ["Минск", "Борисов", "Бобруйск", "Слуцк", "Мозырь", "Негорелое"],
            ["Столбцы", "Раков", "Радошковичи", "Дисна", "Брест", "Гродно", "Пинск", "Вилейка", "Витебск", "Полоцк", "Орша", "Могилёв", "Гомель", "Речица", "Вильно"],
        ),
        "BR-1924-01": (
            ["Минск", "Витебск", "Полоцк", "Орша", "Могилёв", "Бобруйск", "Мозырь"],
            ["Гомель", "Речица", "Дисна", "Брест", "Гродно", "Вильно"],
        ),
        "BR-1926-01": (
            ["Минск", "Витебск", "Могилёв", "Гомель", "Речица", "Добруш", "Мозырь"],
            ["Брест", "Пинск", "Барановичи", "Гродно", "Белосток", "Вилейка", "Вильно", "Смоленск"],
        ),
        "BR-1939-01": (
            ["Минск", "Витебск", "Могилёв", "Гомель", "Брест", "Пинск", "Барановичи", "Гродно", "Белосток", "Вилейка"],
            ["Вильно", "Смоленск"],
        ),
    }

    for gid, (must_in, must_out) in expectations.items():
        poly = ring_to_coords(arcs, rings[gid])
        for c in must_in:
            assert point_in_poly(*cities[c], poly), f"{gid}: expected {c} INSIDE, got OUTSIDE"
        for c in must_out:
            assert not point_in_poly(*cities[c], poly), f"{gid}: expected {c} OUTSIDE, got INSIDE"


def build_stages_metadata(raw_stages: list[dict[str, Any]], poly_ids: set[str]) -> list[dict[str, Any]]:
    stages_out: list[dict[str, Any]] = []
    for idx, st in enumerate(raw_stages):
        sid = st["stage_id"]
        valid_from = st["date"]
        if idx + 1 < len(raw_stages):
            next_start = dt.date.fromisoformat(raw_stages[idx + 1]["date"])
            valid_to = (next_start - dt.timedelta(days=1)).isoformat()
        else:
            valid_to = "1939-12-31"

        if sid in NO_BORDER_REASONS:
            geometry_id: str | None = None
        elif sid == "BR-1938-01":
            geometry_id = "BR-1926-01"
        else:
            assert sid in poly_ids, f"Missing polygon for {sid}"
            geometry_id = sid

        line_style = "dashed" if sid in {"BR-1919-01", "BR-1919-02", "BR-1920-02"} else "solid"

        parts = [st["area_note"].strip()]
        if st.get("included_territories"):
            parts.append("В составе: " + "; ".join(st["included_territories"]) + ".")
        if st.get("excluded_territories"):
            parts.append("Вне границы: " + "; ".join(st["excluded_territories"]) + ".")
        if sid == "BR-1938-01":
            parts.append(
                "Примечание о периоде 17.09–13.11.1939: до юридического оформления воссоединения 14 ноября 1939 г. "
                "на карте показана действовавшая государственная граница БССР 1926/1938 г."
            )

        entry: dict[str, Any] = {
            "stage_id": sid,
            "title": st["title"],
            "valid_from": valid_from,
            "valid_to": valid_to,
            "geometry_id": geometry_id,
            "line_style": line_style,
            "area_km2": st.get("area_km2"),
            "population_est": st.get("population_est"),
            "legal_act": st["legal_act"],
            "description": " ".join(parts),
            "sources": BORDER_SOURCES[sid],
        }
        if sid in NO_BORDER_REASONS:
            entry["no_border_reason"] = NO_BORDER_REASONS[sid]
        stages_out.append(entry)

    return stages_out


def main() -> None:
    with open(BORDERS_JSON_PATH, "r", encoding="utf-8") as f:
        raw_borders = json.load(f)

    arcs, rings = build_shared_arcs()
    validate_truth_table(arcs, rings)
    topology = quantize_topojson(arcs, rings)
    topology["stages"] = build_stages_metadata(raw_borders["stages"], set(rings.keys()))

    payload = json.dumps(topology, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    gz_size = len(gzip.compress(payload, compresslevel=9))
    assert gz_size <= MAX_GZIP_BYTES, f"borders.topo.json exceeds 30 KB gzip budget: {gz_size} bytes"

    with open(OUT_TOPO_PATH, "wb") as f:
        f.write(payload)

    print(
        f"TOPO_OK: geometries={len(rings)}, stages={len(topology['stages'])}, "
        f"arcs={len(topology['arcs'])}, raw={len(payload)} B, gzip={gz_size} B (budget {MAX_GZIP_BYTES} B)"
    )


if __name__ == "__main__":
    main()
