"""Build monthly 부산김해경전철 and local 코레일 overlays from official files in data/."""

import calendar
import html
import json
import re
import zipfile
from collections import defaultdict
from pathlib import Path
from xml.etree import ElementTree

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data"
PUBLIC = ROOT / "frontend/public/data/subway"
XML = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
KRIC = "https://www.kric.go.kr/jsp/industry/rss/citystapassList.jsp?q_org_cd=A010010041"
KORAIL = "https://info.korail.com/info/selectBbsNttList.do?bbsNo=425&key=867"


def canonical(name):
    return re.sub(r"\s+|\(부산\)", "", name)


def build_feed(route, provider, source, months):
    geo = json.loads((PUBLIC / "regional-stations.geojson").read_text(encoding="utf-8"))
    stations = []
    for feature in geo["features"]:
        props = feature["properties"]
        if props["routeId"] != route:
            continue
        name = props["name"]
        stations.append({
            "id": f"{name}:{route}",
            "label": f"{name} · {props['lineName']}",
            "coordinates": feature["geometry"]["coordinates"],
            "routes": [route],
            "shift": 0,
            "months": months.pop(canonical(name)),
        })
    if months:
        raise ValueError(f"Unmatched stations: {list(months)}")
    return {
        "provider": provider,
        "source": source,
        "months": sorted({month for s in stations for month in s["months"]}),
        "stations": stations,
    }


def gimhae():
    stations = defaultdict(dict)
    for year in range(2022, 2027):
        names = set()
        last_month = 10 if year == 2026 else 12
        for prefix in ("kric-bgl-", "kric-bgl-p2-"):
            body = (RAW / f"{prefix}{year}.html").read_text(encoding="utf-8")
            for row in re.findall(r"<tr\b[^>]*>(.*?)</tr>", body, re.S | re.I):
                cells = [
                    html.unescape(re.sub(r"<[^>]*>", "", value)).strip()
                    for value in re.findall(r"<td\b[^>]*>(.*?)</td>", row, re.S | re.I)
                ]
                if len(cells) != 28 or cells[1] != "부산김해경전철":
                    continue
                name = canonical(cells[0])
                if name in names:
                    raise ValueError(f"Duplicate KRIC station: {year}, {name}")
                names.add(name)
                values = [int(value.replace(",", "")) for value in cells[2:]]
                for direction in (0, 1):
                    if values[direction] != sum(values[2 + direction::2]):
                        raise ValueError(f"Incorrect KRIC monthly total: {year}, {name}")
                for month in range(1, last_month + 1):
                    stations[name][f"{year}-{month:02d}"] = [
                        *values[2 * month:2 * month + 2], calendar.monthrange(year, month)[1]
                    ]
        if len(names) != 21:
            raise ValueError(f"Expected 21 KRIC stations in {year}, found {len(names)}")
    return build_feed("busan-gimhae", "철도산업정보센터", KRIC, stations)


# The official workbook changed column positions and worksheets across releases.
DONGHAE_LAYOUT = {2018: (3, "C"), 2019: (2, "C"), 2023: (1, "D")}
DONGHAE_OPENED = {
    "부산원동": (2020, 3, 28),
    **{name: (2021, 12, 28) for name in ("좌천", "월내", "서생", "남창", "망양", "덕하", "개운포", "태화강")},
}


def korail_rows(year, sheet):
    with zipfile.ZipFile(RAW / f"donghae-ridership-reference-{year}.xlsx") as workbook:
        strings = [
            "".join(node.text or "" for node in cell.findall(".//m:t", XML))
            for cell in ElementTree.fromstring(workbook.read("xl/sharedStrings.xml"))
        ]
        root = ElementTree.fromstring(workbook.read(f"xl/worksheets/sheet{sheet}.xml"))
        rows = []
        for row in root.findall(".//m:row", XML):
            values = {}
            for cell in row.findall("m:c", XML):
                value = cell.findtext("m:v", namespaces=XML)
                if value is not None:
                    column = cell.get("r").rstrip("0123456789")
                    values[column] = strings[int(value)] if cell.get("t") == "s" else value
            rows.append(values)
    return rows


def korail_stats(line, first_year, first_station_month, openings, station_counts):
    stations = defaultdict(dict)
    for year in range(first_year, 2027):
        sheet, direction = DONGHAE_LAYOUT.get(year, (1, "C"))
        rows = korail_rows(year, sheet)
        expected = station_counts.get(year, station_counts["default"])
        if year >= 2024:
            block = [r for r in rows if r.get("A") == line and r.get("B") and r.get(direction) in ("승차", "하차")]
        else:
            end = next(i for i, row in enumerate(rows) if row.get("B") == f"{line} 합계")
            # Every station has a boarding row followed by an alighting row.
            block = rows[end - 2 * expected:end]
        pairs = defaultdict(dict)
        for row in block:
            name = canonical(row["B"])
            kind = row[direction]
            counts = [int(row[chr(ord(direction) + month)]) for month in range(1, 13)]
            if kind in pairs[name] or sum(counts) != int(row[chr(ord(direction) + 13)]):
                raise ValueError(f"Invalid Korail station totals: {year}, {name}, {kind}")
            pairs[name][kind] = counts
        if len(pairs) != expected:
            raise ValueError(f"Expected {expected} Korail stations in {year}, found {len(pairs)}")
        for name, counts in pairs.items():
            opened_year, opened_month, first_day = openings.get(name, first_station_month)
            for month in range(1, 11 if year == 2026 else 13):
                if (year, month) < (opened_year, opened_month):
                    continue
                days = calendar.monthrange(year, month)[1]
                if (year, month) == (opened_year, opened_month):
                    days -= first_day - 1
                stations[name][f"{year}-{month:02d}"] = [
                    counts["승차"][month - 1], counts["하차"][month - 1], days
                ]
    return stations


def donghae():
    stats = korail_stats("동해선", 2017, (2017, 1, 1), DONGHAE_OPENED,
                        {2017: 14, 2018: 14, 2019: 14, 2020: 15, "default": 23})
    return build_feed("donghae", "한국철도공사", KORAIL, stats)


def daegyeong():
    stats = korail_stats("대경선", 2024, (2024, 12, 14), {"북삼": (2026, 2, 28)},
                        {2024: 7, 2025: 7, "default": 8})
    return build_feed("daegyeong", "한국철도공사 · 대경선", KORAIL, stats)


if __name__ == "__main__":
    feeds = [
        (PUBLIC / "busan-gimhae-ridership.json", gimhae()),
        (RAW / "donghae-ridership.local.json", donghae()),
        (RAW / "daegyeong-ridership.local.json", daegyeong()),
    ]
    for path, feed in feeds:
        path.write_text(json.dumps(feed, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
        print(f"{path.name}: {len(feed['stations'])} stations, {feed['months'][0]} to {feed['months'][-1]}")
