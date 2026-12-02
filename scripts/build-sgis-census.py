"""Generate nationwide SGIS census map assets from an extracted download."""

from argparse import ArgumentParser
from collections import defaultdict
import csv
import gzip
import json
from pathlib import Path

from pyproj import Transformer
import shapefile
from shapely import orient_polygons, set_precision, transform
from shapely.geometry import mapping, shape


YEARS = list(range(2024, 2014, -1))
PROJECT = Transformer.from_crs(5179, 4326, always_xy=True)
GRID_SCALES = {500: ("500M", 20000), 100000: ("100K", None)}
ADMIN_METRICS = {
    "male": ("인구총괄(총인구)", "to_in_007", int),
    "female": ("인구총괄(총인구)", "to_in_008", int),
    "meanAge": ("인구총괄(평균나이)", "to_in_002", float),
    "density": ("인구총괄(인구밀도)", "to_in_003", float),
    "ageing": ("인구총괄(노령화지수)", "to_in_004", float),
    "oldDependency": ("인구총괄(노년부양비)", "to_in_005", float),
    "youngDependency": ("인구총괄(유년부양비)", "to_in_006", float),
    "households": ("가구총괄", "to_ga_001", int),
    "businesses": ("산업분류별(*)_총괄사업체수", "to_fa_010", int),
    "workers": ("산업분류별(*)_총괄종사자수", "to_em_020", int),
}


def totals(files, year, encoding, code_length=None, metric_code="to_in_001", parse=int):
    values = {}
    for file in files:
        with file.open(encoding=encoding, newline="") as stream:
            for row_year, code, metric, count in csv.reader(stream):
                if row_year != str(year) or metric != metric_code:
                    continue
                if code_length and len(code) != code_length:
                    continue
                if code in values:
                    raise ValueError(f"Duplicate code {code} in {file}")
                values[code] = parse(count) if count not in ("", "N/A") else None
    if not values:
        raise ValueError(f"No population totals for {year}")
    return values


def write(directory, name, data):
    content = json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    path = directory / name
    if path.suffix == ".gzip":
        path.write_bytes(gzip.compress(content.encode("utf-8"), compresslevel=6, mtime=0))
    else:
        path.write_text(content, encoding="utf-8")


def admin_census(source):
    annual = [
        totals(source.glob(f"**/(행정구역)2025년기준_{year}년_인구총괄(총인구).csv"), year, "utf-8-sig", 8)
        for year in YEARS
    ]
    with shapefile.Reader(str(source / "bnd_all_00_2025_2Q/bnd_dong_00_2025_2Q.zip")) as reader:
        features = []
        codes = set()
        for row in reader.iterShapeRecords():
            code = row.record.ADM_CD
            if code in codes or row.record.BASE_DATE != "20250630":
                raise ValueError(f"Unexpected boundary record {code}")
            codes.add(code)
            geometry = shape(row.shape.__geo_interface__)
            if not geometry.is_valid:
                geometry = geometry.buffer(0)
            geometry = geometry.simplify(8, preserve_topology=True)
            geometry = transform(geometry, PROJECT.transform, interleaved=False)
            geometry = orient_polygons(set_precision(geometry, 0.000001))
            if geometry.is_empty or not geometry.is_valid:
                raise ValueError(f"Invalid drawing geometry {code}")
            features.append({
                "type": "Feature",
                "properties": {
                    "name": row.record.ADM_NM,
                    "code": code,
                    "population": [values.get(code) for values in annual],
                },
                "geometry": mapping(geometry),
            })
    if len(codes) != 3559 or annual[0].keys() != codes:
        raise ValueError("Incomplete 2024 administrative census coverage")
    return {"type": "FeatureCollection", "features": features}


def admin_metrics(source, codes):
    data = {}
    for metric, (filename, metric_code, parse) in ADMIN_METRICS.items():
        series = []
        for year in YEARS:
            files = sorted(source.glob(f"**/(행정구역)2025년기준_{year}년_{filename}.csv"))
            if "*" in filename:
                # 2023 includes both the 10th and 11th KSIC revisions.
                files = files[-1:]
            values = totals(files, year, "utf-8-sig", 8, metric_code, parse)
            if values.keys() != codes:
                raise ValueError(f"Incomplete administrative coverage for {metric}/{year}")
            series.append(values)
        data[metric] = {code: [values[code] for values in series] for code in sorted(codes)}
    return data


def grid_census(source, output):
    inputs = defaultdict(list)
    for file in source.glob("**/*년_인구_*_1K.csv"):
        inputs[int(file.name[:4])].append(file)
    annual = [totals(inputs[year], year, "cp949") for year in YEARS]
    codes = set().union(*annual)
    cells = {}
    for file in sorted(source.glob("**/grid_*_1K.shp")):
        with shapefile.Reader(str(file)) as reader:
            for row in reader.iterShapeRecords(fields=["GRID_CD"]):
                code = row.record.GRID_CD
                if code not in codes:
                    continue
                x, y, east, north = row.shape.bbox
                if code in cells or (east - x, north - y) != (1000, 1000):
                    raise ValueError(f"Unexpected 1 km cell {code}")
                cells[code] = [
                    [round(lon, 6), round(lat, 6)]
                    for lon, lat in zip(*PROJECT.transform([x, east, east, x], [y, y, north, north]))
                ]
    if codes != cells.keys():
        raise ValueError(f"{len(codes - cells.keys())} population cells lack a boundary")
    ordered = sorted(codes)
    write(output, "cells.json.gzip", [cells[code] for code in ordered])
    for year, values in zip(YEARS, annual):
        write(output, f"grid-{year}.json", [values.get(code) for code in ordered])
        print(f"{year}: {len(values)} cells with a population record")


def grid_tiles(source, output, meters):
    suffix, tile_size = GRID_SCALES[meters]
    directory = output / f"grid-{meters}m"
    directory.mkdir(parents=True, exist_ok=True)
    boundaries = sorted(source.glob(f"**/grid_*_{suffix}.shp"))
    csv_paths = {file.stem: file for file in source.glob(f"**/*년_인구_*_{suffix}.csv")}
    manifest = []
    nationwide = []
    counts = [0] * len(YEARS)
    for zone_index, file in enumerate(boundaries):
        zone = file.stem.split("_")[1]
        annual = [
            totals([csv_paths[f"{year}년_인구_{zone}_{suffix}"]], year, "cp949")
            for year in YEARS
        ]
        unmatched = set().union(*annual)
        for index, values in enumerate(annual):
            counts[index] += sum(value is not None for value in values.values())
        buckets = defaultdict(list)
        with shapefile.Reader(str(file)) as reader:
            for record in reader.iterRecords(fields=["GRID_CD"]):
                code = record.GRID_CD
                if code not in unmatched:
                    continue
                unmatched.remove(code)
                x, y, east, north = reader.shape(record.oid).bbox
                if (east - x, north - y) != (meters, meters):
                    raise ValueError(f"Unexpected {meters} m cell {code}")
                series = [values.get(code) for values in annual]
                if any(value is not None for value in series):
                    bucket = (int(x // tile_size), int(y // tile_size)) if tile_size else (0, 0)
                    buckets[bucket].append((x, y, series))
        if unmatched:
            raise ValueError(f"{meters} m {zone}: {len(unmatched)} cells lack a boundary")
        for (tile_x, tile_y), cells in sorted(buckets.items()):
            if tile_size:
                key = f"{zone_index}-{tile_x}-{tile_y}"
                manifest.append(write_grid_tile(directory, key, meters, cells))
            else:
                nationwide.extend(cells)
    if not tile_size:
        manifest.append(write_grid_tile(directory, "national", meters, nationwide))
    if not manifest or not all(counts):
        raise ValueError(f"Missing {meters} m population data")
    write(directory, "index.json", manifest)
    print(f"{meters} m: {len(manifest)} files, cells by year {dict(zip(YEARS, counts))}", flush=True)


def write_grid_tile(directory, key, meters, cells):
    xs, ys = [], []
    for x, y, _ in cells:
        xs.extend((x, x + meters, x + meters, x))
        ys.extend((y, y, y + meters, y + meters))
    lons, lats = PROJECT.transform(xs, ys)
    rows = []
    for i, (_, _, series) in enumerate(cells):
        corners = [[round(lons[j], 6), round(lats[j], 6)] for j in range(i * 4, i * 4 + 4)]
        rows.append([corners, series])
    write(directory, f"{key}.json.gzip", rows)
    return [key, min(lons), min(lats), max(lons), max(lats)]


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--grid-meters", type=int, choices=GRID_SCALES, nargs="+",
                        help="Build only the selected additional grid scales")
    args = parser.parse_args()
    if args.grid_meters:
        for meters in args.grid_meters:
            grid_tiles(args.source, args.output, meters)
        return
    admin = admin_census(args.source)
    metrics = admin_metrics(args.source, {feature["properties"]["code"] for feature in admin["features"]})
    args.output.mkdir(parents=True, exist_ok=True)
    write(args.output, "dongs.json.gzip", admin)
    write(args.output, "dong-metrics.json.gzip", metrics)
    grid_census(args.source, args.output)
    for meters in GRID_SCALES:
        grid_tiles(args.source, args.output, meters)
    write(args.output, "index.json", {"years": YEARS, "boundaryDate": "2025-06-30"})
    print(f"{len(admin['features'])} administrative boundaries")


if __name__ == "__main__":
    main()
