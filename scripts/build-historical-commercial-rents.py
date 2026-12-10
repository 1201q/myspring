"""Join the 2019–2021 R-ONE rent exports to their survey boundaries."""

import argparse
import csv
import json
import math
import struct
from decimal import Decimal
from pathlib import Path


KINDS = {"complex": "집합", "small": "소규모", "large": "중대형"}
SEOUL_SUMMARIES = {"도심", "강남", "영등포신촌", "기타"}

# The 2021 upload DBF retains the old names and province codes. The 2021 reference
# maps and R-ONE tables use the newer names for the same locations.
NAMES_2021 = {
    "미아사거리": "미아/미아삼거리",
    "현풍테크노폴리스": "현풍대구테크노폴리스",
    "계양계산": "계양구",
    "울산농소": "울산북구",
    "광명철산": "광명",
    "분당역세권": "분당",
    "일산라페스타": "일산동구",
    "강릉중부": "강릉",
    "원주중앙/일산": "원주",
    "춘천명동": "춘천",
    "청주성안길": "청주",
    "충주연수칠금": "충주",
    "보령문화의전당": "보령",
    "서산터미널": "서산",
    "예산시장": "예산읍",
    "태안터미널": "태안",
    "군산구도심": "군산",
    "김제시장": "김제",
    "남원광한루": "남원",
    "정읍중심": "정읍",
    "목포구도심": "목포",
    "순천원도심": "순천",
    "경주도심": "경주",
    "구미역": "구미",
    "문경점촌흥덕": "문경",
    "안동구도심": "안동",
    "영주중앙": "영주",
    "포항도심": "포항",
    "거제고현": "거제",
    "김해시청/동상시장": "김해",
    "양산구도심": "양산",
    "진해석동": "진해",
}
NAMES_2019 = {
    "남항동": "부산 영도구 남항동",
    "공주웅진동": "충남 공주시 웅진동",
    "구미선주원남동": "경북 구미시 선주원남동",
    "상주동문동": "경북 상주시 동문동",
}


def dbf_rows(path, encoding):
    data = path.read_bytes()
    count, header_size, row_size = struct.unpack_from("<IHH", data, 4)
    fields = [
        (data[pos:pos + 11].split(b"\0", 1)[0].decode(encoding), data[pos + 16])
        for pos in range(32, header_size - 1, 32)
    ]
    for start in range(header_size, header_size + count * row_size, row_size):
        if data[start] != 32:
            raise ValueError(f"{path.name}: unexpected inactive row")
        pos = start + 1
        row = {}
        for name, width in fields:
            row[name] = data[pos:pos + width].decode(encoding).strip()
            pos += width
        yield row


def read_shapes(path):
    if "Mercator_Auxiliary_Sphere" not in path.with_suffix(".prj").read_text():
        raise ValueError(f"{path.name}: expected Web Mercator")
    data = path.read_bytes()
    shapes = {}
    offset = 100
    for ordinal, row in enumerate(dbf_rows(path.with_suffix(".dbf"), "utf-8"), 1):
        record, words = struct.unpack_from(">II", data, offset)
        start = offset + 8
        offset = start + words * 2
        if record != ordinal or struct.unpack_from("<I", data, start)[0] != 5:
            raise ValueError(f"{path.name}: expected polygon record {ordinal}")
        raw = data[start:offset]
        name = row["name"]
        # These exports repeat some outlines verbatim. Retain one record per name.
        if name in shapes and shapes[name][1] != raw:
            raise ValueError(f"{path.name}: different outlines for {name}")
        shapes.setdefault(name, (ordinal, raw))
    if offset != len(data):
        raise ValueError(f"{path.name}: SHP and DBF record counts differ")
    return shapes


def geometry(record):
    parts, count = struct.unpack_from("<II", record, 36)
    starts = (*struct.unpack_from(f"<{parts}I", record, 44), count)
    points = list(struct.iter_unpack("<dd", record[44 + 4 * parts:]))
    if len(points) != count:
        raise ValueError("Incomplete polygon record")
    shells, holes = [], []
    for start, end in zip(starts, starts[1:]):
        ring = points[start:end]
        if len(ring) < 4 or ring[0] != ring[-1]:
            raise ValueError("Expected a closed polygon ring")
        x0, y0 = ring[0]
        area = sum(
            (x - x0) * (v - y0) - (u - x0) * (y - y0)
            for (x, y), (u, v) in zip(ring, ring[1:])
        )
        if not area:
            raise ValueError("Polygon ring has no area")
        if area < 0:
            shells.append((-area, [ring]))
        else:
            holes.append(ring)
    for hole in holes:
        x, y = hole[0]
        containing_shells = []
        for area, rings in shells:
            shell = rings[0]
            crossings = sum(
                (ay > y) != (by > y) and x < ax + (bx - ax) * (y - ay) / (by - ay)
                for (ax, ay), (bx, by) in zip(shell, shell[1:])
            )
            if crossings % 2:
                containing_shells.append((area, rings))
        min(containing_shells, key=lambda item: item[0])[1].append(hole)
    polygons = [
        [list(map(web_mercator_to_lonlat, reversed(ring))) for ring in rings]
        for _, rings in shells
    ]
    if not polygons:
        raise ValueError("Polygon has no exterior ring")
    if len(polygons) == 1:
        return {"type": "Polygon", "coordinates": polygons[0]}
    return {"type": "MultiPolygon", "coordinates": polygons}


def web_mercator_to_lonlat(point):
    x, y = point
    radius = 6378137
    return [round(math.degrees(x / radius), 6), round(math.degrees(math.atan(math.sinh(y / radius))), 6)]


def read_rents(downloads, year):
    rates = {}
    for kind, label in KINDS.items():
        filename = downloads / f"임대동향 지역별 임대료({year}년)_{label} 상가.txt"
        with filename.open(encoding="utf-8-sig", newline="") as source:
            header, metric, units, *rows = list(csv.reader(source))
        if header[4:] != [f"{year}년 {q}분기" for q in range(1, 5)] or (
            metric[4:] != ["임대료"] * 4 or units[4:] != ["천원/㎡"] * 4
        ):
            raise ValueError(f"{filename.name}: unexpected period or units")
        for _, province, group, published_name, *values in rows:
            if province == published_name or (
                province == "서울" and group == published_name and published_name in SEOUL_SUMMARIES
            ):
                continue
            name = "제주" if published_name == "(하위)제주" else published_name
            market = rates.setdefault(name, {"name": name, "region": province})
            if market["region"] != province or f"{kind}_{year}q1" in market:
                raise ValueError(f"{filename.name}: duplicate or ambiguous market {name}")
            for quarter, raw in enumerate(values, 1):
                amount = Decimal(raw.replace(",", "")) * 1000
                if amount <= 0 or amount != amount.to_integral_value():
                    raise ValueError(f"{filename.name}: invalid rent {raw} for {name}")
                market[f"{kind}_{year}q{quarter}"] = int(amount)
    return rates


def write_dataset(out, year, shapes, rates, aliases, names, variant="", provinces=None):
    features = []
    points = []
    rate_keys = [f"{kind}_{year}q{q}" for kind in KINDS for q in range(1, 5)]
    for name in sorted(names):
        # 제주 is the display name of the R-ONE submarket labelled (하위)제주.
        boundary_name = aliases.get(name, name)
        record_id, record = shapes[boundary_name]
        market = rates[name]
        if provinces is not None and provinces[boundary_name] != market["region"]:
            raise ValueError(f"Unmatched province for {year} {name}")
        rents = {key: market.get(key) for key in rate_keys}
        outline = geometry(record)
        polygons = [outline["coordinates"]] if outline["type"] == "Polygon" else outline["coordinates"]
        points.extend(point for polygon in polygons for ring in polygon for point in ring)
        features.append({
            "type": "Feature", "id": record_id,
            "geometry": outline,
            "properties": {"name": name, "region": market["region"], **rents},
        })
    bbox = [
        min(p[0] for p in points), min(p[1] for p in points),
        max(p[0] for p in points), max(p[1] for p in points),
    ]
    if not (124 < bbox[0] < bbox[2] < 132 and 32 < bbox[1] < bbox[3] < 39):
        raise ValueError(f"{year}: geometry is outside the expected survey area")
    path = out / f"national-commercial-rents-{year}q1-{year}q4{variant}.geojson"
    data = {"type": "FeatureCollection", "bbox": bbox, "features": features}
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{path.name}: {len(features)} markets")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("boundary_root", type=Path, help="Folder containing 상권구획도 and the 2021 upload folder")
    parser.add_argument("downloads", type=Path, help="Folder containing the nine R-ONE TXT exports")
    parser.add_argument("--out", type=Path, default=Path("frontend/public/data"))
    args = parser.parse_args()
    shapes = {
        year: read_shapes(args.boundary_root / "상권구획도" / f"상권구획도{year}.shp")
        for year in (2019, 2020, 2021)
    }
    rates = {year: read_rents(args.downloads, year) for year in shapes}
    complex_names = {name for name, p in rates[2020].items() if "complex_2020q1" in p}
    general_names = {name for name, p in rates[2020].items() if "small_2020q1" in p or "large_2020q1" in p}
    # The 2020 redesign expanded general shops. The collective-shop roster remained
    # the same 178 markets and uses the 2019 outlines for those markets.
    if len(complex_names) != 178 or complex_names != {n for n, p in rates[2019].items() if "complex_2019q1" in p}:
        raise ValueError("The collective-shop market roster changed")
    upload = args.boundary_root / "상권구획도(업로드용)_2021" / "market_area_21_312.dbf"
    provinces = {r["CNAME"]: r["SIDONAME"] for r in dbf_rows(upload, "cp949")}
    for year, names, aliases in [
        (2019, rates[2019].keys(), NAMES_2019),
        (2020, general_names, {}),
        (2021, rates[2021].keys(), NAMES_2021),
    ]:
        # These polygons have no 2020 general-shop row; the collective-shop
        # export uses their 2019 outlines along with its other markets.
        unused = {"상중동", "수완지구", "세종정부청사"} if year == 2020 else set()
        if {aliases.get(name, name) for name in names} != shapes[year].keys() - unused:
            raise ValueError(f"{year}: rent and boundary rosters do not match exactly")
        write_dataset(args.out, year, shapes[year], rates[year], aliases, names,
                      provinces=provinces if year == 2021 else None)
    write_dataset(args.out, 2020, shapes[2019], rates[2020], NAMES_2019, complex_names, "-complex")


if __name__ == "__main__":
    main()
