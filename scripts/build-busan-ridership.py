"""Aggregate Busan Transportation Corporation CSV releases for the subway map."""

import argparse
import csv
import io
import json
import re
from collections import defaultdict
from datetime import date
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "frontend/public/data/subway"
SOURCE = "https://www.data.go.kr/data/3057229/fileData.do"
ALIASES = {
    "부산역": "부산",
    "경성대부경대": "경성대·부경대",
    "국제금융센터부산은행": "국제금융센터·부산은행",
    "국제금융센터": "국제금융센터·부산은행",
    "부산대양산": "부산대양산캠퍼스",
    "좌수영": "수영",
    "반여농산물": "반여농산물시장",
    "동부산대": "윗반송",
}
# The 2024 release records two extra 26-passenger rows alongside the daily totals.
EXTRA_ROWS = {("119", "2024-07-01", 1), ("227", "2024-07-01", 0)}
# Match transfer gates to their operator station codes across annual releases.
SPLIT_GATES = {
    "서면": {"119": "busan-1", "219": "busan-2"},
    "연산": {"123": "busan-1", "305": "busan-3"},
    "동래": {"125": "busan-1", "402": "busan-4"},
    "덕천": {"233": "busan-2", "313": "busan-3"},
}
SHARED_PRIMARY = {"수영": "busan-2", "미남": "busan-3"}


def aggregate(path, stations):
    raw = path.read_bytes()
    try:
        decoded = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        decoded = raw.decode("cp949")

    rows = {}
    gates = {}
    extra_rows = set()
    reader = csv.DictReader(io.StringIO(decoded))
    hourly = [name for name in reader.fieldnames if re.search(r"시[-~]", name)]
    for row in reader:
        raw_day = row["년월일"].strip()
        if not raw_day and not row["합계"].strip():
            continue
        day = date.fromisoformat(raw_day)
        gate = row["역번호"].strip()
        name = re.sub(r"^\d+|\s+", "", row["역명"])
        name = ALIASES.get(name, name)
        kind = {"승차": 0, "하차": 1}[row["구분"]]
        key = (gate, day, kind)
        if not gate or name not in stations or gates.setdefault(gate, name) != name:
            raise ValueError(f"Unexpected station: {path}, {key}, {name}")
        total = int(row["합계"])
        if total < 0 or total != sum(int(row[column]) for column in hourly):
            raise ValueError(f"Invalid hourly total: {path}, {key}")
        if (gate, day.isoformat(), kind) in EXTRA_ROWS and total == 26:
            if key in extra_rows:
                raise ValueError(f"Repeated extra row: {path}, {key}")
            extra_rows.add(key)
        elif key in rows:
            raise ValueError(f"Duplicate daily total: {path}, {key}")
        else:
            rows[key] = total

    if not extra_rows.issubset(rows):
        raise ValueError(f"Extra row without daily total: {path}")
    for key in extra_rows:
        rows[key] += 26

    groups = {
        gate: (name, SPLIT_GATES[name][gate] if name in SPLIT_GATES else "")
        for gate, name in gates.items()
    }
    direction_days = defaultdict(lambda: [set(), set()])
    daily_counts = defaultdict(lambda: [0, 0])
    for gate, day, kind in rows:
        group = groups[gate]
        month = day.isoformat()[:7]
        direction_days[group, month][kind].add(day)
        daily_counts[group, day][kind] += rows[gate, day, kind]

    station_months = {}
    excluded_rows = 0
    for key, (boarding_days, alighting_days) in direction_days.items():
        complete_days = boarding_days & alighting_days
        excluded_rows += sum(
            (gate, day, kind) in rows
            for day in boarding_days ^ alighting_days
            for gate, group in groups.items()
            if group == key[0]
            for kind in (0, 1)
        )
        if complete_days:
            totals = [sum(daily_counts[key[0], day][kind] for day in complete_days) for kind in (0, 1)]
            station_months[key] = [*totals, len(complete_days)]
    return station_months, len(rows) + len(extra_rows), excluded_rows


def build(paths):
    features = json.loads((DATA / "regional-stations.geojson").read_text(encoding="utf-8"))
    stations = defaultdict(list)
    for feature in features["features"]:
        properties = feature["properties"]
        if properties["routeId"] in ("busan-1", "busan-2", "busan-3", "busan-4"):
            stations[properties["name"]].append(feature)

    coverage = set()
    monthly = defaultdict(dict)
    source_rows = 0
    excluded_rows = 0
    for path in paths:
        release, rows, excluded = aggregate(path, stations)
        release_months = {month for _, month in release}
        if not release_months or release_months & coverage:
            raise ValueError(f"Missing or overlapping source months: {path}")
        coverage.update(release_months)
        source_rows += rows
        excluded_rows += excluded
        for (name, month), counts in release.items():
            monthly[name][month] = counts

    result = []
    for name, markers in sorted(stations.items()):
        markers.sort(key=lambda marker: marker["properties"]["routeId"])
        by_route = {marker["properties"]["routeId"]: marker["geometry"]["coordinates"] for marker in markers}
        split = name in SPLIT_GATES
        primary = SHARED_PRIMARY.get(name, next(iter(by_route)))
        displayed_routes = sorted(by_route, key=lambda route: by_route[route][0]) if split else [primary]
        for index, route in enumerate(displayed_routes):
            group = (name, route if split else "")
            if not monthly[group]:
                raise ValueError(f"No data for station group: {group}")
            routes = [route] if split else list(by_route)
            result.append({
                "id": f"{name}:{route}" if split else name,
                "name": name,
                "label": f"{name} {route[-1]}호선" if split else
                         f"{name} ({'·'.join(r[-1] for r in routes)}호선 통합)" if len(routes) > 1 else name,
                "coordinates": by_route[route],
                "routes": routes,
                "shift": (-16 if index == 0 else 16) if split else 0,
                "months": dict(sorted(monthly[group].items())),
            })

    return {
        "source": SOURCE,
        "months": sorted(coverage),
        "sourceRows": source_rows,
        "excludedRows": excluded_rows,
        "stations": result,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv_paths", type=Path, nargs="+")
    args = parser.parse_args()
    result = build(args.csv_paths)
    output = DATA / "busan-ridership.json"
    output.write_text(
        json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    print(f"{result['sourceRows']} rows, {len(result['months'])} months, {len(result['stations'])} map points")
