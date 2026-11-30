"""Build Daegu, Daejeon and Gwangju monthly ridership feeds."""

import calendar
import csv
import html
import json
import re
from collections import defaultdict
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
AUDIT = ROOT / "data/kric-regional-audit"
PUBLIC = ROOT / "frontend/public/data/subway"
KRIC = "https://www.kric.go.kr/jsp/industry/rss/citystapassList.jsp?q_org_cd="
PORTAL = "https://www.data.go.kr/data/"
FIRST = {
    "daegu": (2006, 1),
    "daejeon": (2006, 3),
    "gwangju": (2004, 7),
}
LAST = (2026, 10)
DAEGU_SPLIT = {"반월당", "명덕", "청라언덕"}
DAEJEON_EXTENSION = {"갈마", "월평", "갑천", "유성온천", "구암", "현충원", "월드컵경기장", "노은", "지족", "반석"}
GWANGJU_EXTENSION = {"김대중컨벤션센터(마륵)", "공항", "송정공원", "광주송정", "도산", "평동"}


def city_markers(city):
    geo = json.loads((PUBLIC / "regional-stations.geojson").read_text(encoding="utf-8"))
    return [f for f in geo["features"] if f["properties"]["routeId"].startswith(f"{city}-")]


def operating_days(city, route, name, year, month):
    start = None
    if city == "daejeon":
        start = (2007, 4, 17) if name.removesuffix("역") in DAEJEON_EXTENSION else (2006, 3, 16)
    elif city == "gwangju" and name in GWANGJU_EXTENSION:
        start = (2008, 4, 11)
    elif city == "daegu":
        if route == "daegu-3":
            start = (2015, 4, 23)
        elif name in {"정평", "임당", "영남대"}:
            start = (2012, 10, 13)
        elif name in {"화원", "설화명곡"}:
            start = (2016, 9, 8)
        elif name in {"대구한의대병원", "부호", "하양"}:
            start = (2024, 12, 21)
    days = calendar.monthrange(year, month)[1]
    if start and (year, month) < start[:2]:
        return 0
    return days - (start[2] - 1 if start and (year, month) == start[:2] else 0)


def month_keys(city):
    year, month = FIRST[city]
    while (year, month) <= LAST:
        yield f"{year}-{month:02d}"
        year, month = (year + 1, 1) if month == 12 else (year, month + 1)


def operator_csv(file_id):
    raw = (AUDIT / f"operator-{file_id}").read_bytes()
    try:
        return list(csv.DictReader(raw.decode("utf-8-sig").splitlines()))
    except UnicodeDecodeError:
        return list(csv.DictReader(raw.decode("cp949").splitlines()))


def integer(text):
    return int(text.replace(",", "").strip())


def daegu_stats(markers):
    def by_month(file_id):
        return {f"{r['년']}-{int(r['월']):02d}": r for r in operator_csv(file_id)}

    boarding, alighting = by_month(15060371), by_month(15060372)
    keys = list(month_keys("daegu"))
    stats = {}
    columns = set()
    for f in markers:
        route, name = f["properties"]["routeId"], f["properties"]["name"]
        column = "대공원" if name == "수성알파시티" else name
        if name in DAEGU_SPLIT:
            column += route[-1]
        columns.add(column)
        stats[route, name] = {
            key: (integer(boarding[key][column]), integer(alighting[key][column])) for key in keys
        }
    if columns != set(alighting[keys[-1]]) - {"년", "월"} or len(columns) != len(markers):
        raise ValueError("Daegu station columns do not match the map")
    return stats


def cells_from_html(path):
    body = path.read_bytes()
    try:
        decoded = body.decode("utf-8-sig")
    except UnicodeDecodeError:
        decoded = body.decode("cp949")
    for row in re.findall(r"<tr\b[^>]*>(.*?)</tr>", decoded, re.S | re.I):
        yield [
            html.unescape(re.sub(r"<[^>]*>", "", cell)).strip()
            for cell in re.findall(r"<td\b[^>]*>(.*?)</td>", row, re.S | re.I)
        ]


def normalized(city, name):
    name = re.sub(r"\s+", "", name)
    if city == "daejeon":
        return name.removesuffix("역")
    aliases = {
        "학동증심사": "학동·증심사입구",
        "학동증심사입구": "학동·증심사입구",
        "김대중컨벤션센터": "김대중컨벤션센터(마륵)",
        "컨벤션센터": "김대중컨벤션센터(마륵)",
        "마륵": "김대중컨벤션센터(마륵)",
        "송정리": "광주송정",
    }
    return aliases.get(name, name)


def kric_stats(city, markers):
    route = f"{city}-1"
    names = {normalized(city, f["properties"]["name"]): f["properties"]["name"] for f in markers}
    stats = defaultdict(dict)
    for year in range(FIRST[city][0], LAST[0] + 1):
        pages = 1 if (city, year) in {("daejeon", 2006), ("gwangju", 2004),
                                   ("gwangju", 2005), ("gwangju", 2006), ("gwangju", 2007)} else 2
        seen = set()
        for page in range(1, pages + 1):
            for row in cells_from_html(AUDIT / f"{city}-{year}-{page}.html"):
                if len(row) != 28 or row[1] != "1호선":
                    continue
                name = names[normalized(city, row[0])]
                if name in seen:
                    raise ValueError(f"Duplicate KRIC station: {city}, {year}, {name}")
                seen.add(name)
                values = [integer(text) for text in row[4:]]
                for number in range(1, 13):
                    month = (year, number)
                    if not FIRST[city] <= month <= LAST or (city == "gwangju" and month == LAST):
                        continue
                    stats[route, name][f"{year}-{number:02d}"] = tuple(values[2 * number - 2:2 * number])
        expected = 12 if (city, year) == ("daejeon", 2006) else 14 if city == "gwangju" and year < 2008 else len(names)
        if len(seen) != expected:
            raise ValueError(f"Expected {expected} stations for {city} in {year}, found {len(seen)}")

    if city == "gwangju":
        totals = defaultdict(int)
        seen = set()
        dates = {date(2026, 10, day).isoformat() for day in range(1, 32)}
        for row in operator_csv(15060048):
            if row["일자"] not in dates:
                continue
            name = names[normalized(city, row["역명"])]
            direction = row["구분"]
            key = (row["일자"], name, direction)
            if key in seen:
                raise ValueError(f"Duplicate Gwangju operator row: {key}")
            seen.add(key)
            totals[name, direction] += sum(integer(v) for k, v in row.items() if re.fullmatch(r"\d\d_\d\d", k))
        expected = {(day, name, direction) for day in dates for name in names.values() for direction in ("승차", "하차")}
        if seen != expected:
            raise ValueError("Incomplete Gwangju operator data for October 2026")
        for name in names.values():
            stats[route, name]["2026-10"] = (totals[name, "승차"], totals[name, "하차"])
    return stats


def build(city, provider, source, source_override=None):
    markers = city_markers(city)
    stats = daegu_stats(markers) if city == "daegu" else kric_stats(city, markers)
    stations = []
    for f in markers:
        props = f["properties"]
        route, name = props["routeId"], props["name"]
        months = {}
        for key, counts in sorted(stats[route, name].items()):
            y, m = map(int, key.split("-"))
            days = operating_days(city, route, name, y, m)
            # Historical tables use paired zeros for stations that were not operating.
            if days and any(counts):
                months[key] = [*counts, days]
        if not months:
            raise ValueError(f"No months available: {city}, {name}, {route}")
        peers = [other for other in markers if other["properties"]["name"] == name]
        split = len(peers) > 1
        shift = 0
        if split:
            peers.sort(key=lambda other: (other["geometry"]["coordinates"][0], other["properties"]["routeId"]))
            shift = -16 if peers[0] == f else 16
        stations.append({
            "id": f"{name}:{route}",
            "label": f"{name} · {props['lineName']}",
            "coordinates": f["geometry"]["coordinates"],
            "routes": [route],
            "shift": shift,
            "months": months,
        })
    coverage = sorted({key for s in stations for key in s["months"]})
    if coverage != list(month_keys(city)):
        raise ValueError(f"Missing service months: {city}")
    result = {"provider": provider, "source": source, "months": coverage, "stations": stations}
    if source_override:
        result["sourceOverride"] = source_override
    print(f"{city}: {len(stations)} stations, {len(coverage)} months")
    return result


if __name__ == "__main__":
    feeds = {
        "daegu": build("daegu", "대구교통공사", PORTAL + "15060372/fileData.do"),
        "daejeon": build("daejeon", "철도산업정보센터 · 대전", KRIC + "A010010025"),
        "gwangju": build("gwangju", "철도산업정보센터 · 광주", KRIC + "A010010026", {
            "from": "2026-10",
            "provider": "광주교통공사",
            "source": PORTAL + "15060048/fileData.do",
        }),
    }
    for name, feed in feeds.items():
        (PUBLIC / f"{name}-ridership.json").write_text(
            json.dumps(feed, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8"
        )
