"""Build viewport tiles from the 2026-11-20 land characteristics SHP release.

Requires pyshp, pyproj and Shapely. Place the district ZIPs in
data/land-characteristics/raw and run this script from the repository checkout.
"""

import gzip
import json
import re
from argparse import ArgumentParser
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
from io import BytesIO
from math import floor
from pathlib import Path
from shutil import copyfileobj
from statistics import median
from tempfile import TemporaryFile
from zipfile import ZipFile, is_zipfile

import shapefile
from pyproj import CRS, Transformer
from shapely.geometry import shape


ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data/land-characteristics/raw"
PUBLIC = ROOT / "frontend/public/data"
OUTPUT = PUBLIC / "land-price/202601"
RELEASE = "20261120"
REFERENCE = "2026.01"
TO_MAP = Transformer.from_crs(5186, 4326, always_xy=True).transform
CELLS_PER_TILE = 20


def write_json(path, data, *, compressed=False):
    path.parent.mkdir(parents=True, exist_ok=True)
    encoded = json.dumps(data, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    path.write_bytes(gzip.compress(encoded, mtime=0) if compressed else encoded)


def load_parcels(path):
    fine = defaultdict(list)
    with ZipFile(path) as archive, TemporaryFile(dir=RAW) as geometry, TemporaryFile(dir=RAW) as attributes:
        stem = next(name.removesuffix(".shp") for name in archive.namelist() if name.lower().endswith(".shp"))
        crs = CRS.from_wkt(archive.read(f"{stem}.prj").decode("ascii"))
        if crs.to_epsg() != 5186 and crs.to_json_dict().get("id") != {"authority": "EPSG", "code": 5186}:
            raise ValueError(f"{path.name}: expected EPSG:5186, got {crs}")
        # A single provincial district can have an uncompressed DBF larger than 2 GB.
        for suffix, target in [("shp", geometry), ("dbf", attributes)]:
            with archive.open(f"{stem}.{suffix}") as source:
                copyfileobj(source, target, length=1024 * 1024)
            target.seek(0)
        with shapefile.Reader(shp=geometry, shx=BytesIO(archive.read(f"{stem}.shx")), dbf=attributes, encoding="cp949") as parcels:
            for parcel in parcels.iterShapeRecords(fields=["A8", "A9", "A25"], skip_shaperecs_with_del_flag_marked=True):
                price = parcel.record["A25"]
                if price is None or price <= 0:
                    continue
                if (parcel.record["A8"], parcel.record["A9"]) != ("2026", "01"):
                    continue
                if parcel.shape.shapeType == shapefile.NULL:
                    continue
                west, south, east, north = parcel.shape.bbox
                x, y = floor(west / 100), floor(south / 100)
                if x == floor(east / 100) and y == floor(north / 100):
                    fine[x, y].append(price)
                    continue
                point = shape(parcel.shape.__geo_interface__).representative_point()
                if not point.is_empty:
                    fine[floor(point.x / 100), floor(point.y / 100)].append(price)
    return fine


def accumulate(source, target, divisor):
    for (x, y), values in source.items():
        target[x // divisor, y // divisor].extend(values)


def write_tiles(directory, prices, meters):
    tiles = defaultdict(list)
    for (x, y), values in sorted(prices.items()):
        west, south = x * meters, y * meters
        east, north = west + meters, south + meters
        corners = [(west, south), (east, south), (east, north), (west, north)]
        ring = [[round(value, 6) for value in TO_MAP(*corner)] for corner in corners]
        ring.append(ring[0])
        tiles[x // CELLS_PER_TILE, y // CELLS_PER_TILE].append({
            "type": "Feature",
            "properties": {"price": median(values)},
            "geometry": {"type": "Polygon", "coordinates": [ring]},
        })

    index = []
    for (x, y), features in sorted(tiles.items()):
        tile = f"{meters}-{x}-{y}"
        points = [point for feature in features for point in feature["geometry"]["coordinates"][0]]
        xs, ys = zip(*points)
        index.append([tile, min(xs), min(ys), max(xs), max(ys)])
        write_json(directory / f"{tile}.geojson.gz", {"type": "FeatureCollection", "features": features}, compressed=True)
    return index


def write_district(directory, prices):
    coarse = defaultdict(list)
    accumulate(prices, coarse, 5)
    write_json(directory / "index.json", {"100": write_tiles(directory, prices, 100), "500": write_tiles(directory, coarse, 500)})


def build_region(boundary, sources):
    region = boundary.name.removesuffix("-20261001.geojson")
    features = json.loads(boundary.read_text(encoding="utf-8"))["features"]
    members = {str(p["code"]): p.get("members", []) for p in (item["properties"] for item in features)}
    expected = sorted(code for code, children in members.items() if not children)
    available = []
    overview = defaultdict(list)
    parents = {parent: defaultdict(list) for parent, children in members.items() if children and all(code in sources for code in children)}
    child_parent = {code: parent for parent in parents for code in members[parent]}
    cell_count = parcel_count = 0
    for code in expected:
        source = sources.get(code)
        if not source:
            continue
        prices = load_parcels(source)
        if not prices:
            print(f"{source.name}: no positive {REFERENCE} prices", flush=True)
            continue
        write_district(OUTPUT / region / code, prices)
        accumulate(prices, overview, 10)
        if code in child_parent:
            accumulate(prices, parents[child_parent[code]], 1)
        available.append(code)
        cell_count += len(prices)
        parcel_count += sum(map(len, prices.values()))

    covered = len(available)
    available_set = set(available)
    for parent, prices in parents.items():
        if available_set.issuperset(members[parent]):
            write_district(OUTPUT / region / parent, prices)
            available.append(parent)

    if covered:
        directory = OUTPUT / region / "overview"
        write_json(directory / "index.json", {"1000": write_tiles(directory, overview, 1000)})
        print(f"{region}: {covered}/{len(expected)} districts", flush=True)
    return region, {"areas": sorted(available), "covered": covered, "total": len(expected)}, parcel_count, cell_count


def find_archives(directories):
    sources = {}
    pattern = re.compile(rf"AL_D194_(\d{{5}})_{RELEASE}(?: \(\d+\))?\.zip", re.IGNORECASE)
    for directory in directories:
        for path in sorted(directory.glob(f"AL_D194_*_{RELEASE}*.zip"), key=lambda item: item.stat().st_size, reverse=True):
            match = pattern.fullmatch(path.name)
            if match and match[1] not in sources and is_zipfile(path):
                sources[match[1]] = path
    return sources


def build(archives, regions):
    boundaries = sorted((PUBLIC / "sigungu").glob("*-20261001.geojson"))
    catalog_path = OUTPUT / "index.json"
    coverage = {}
    if regions:
        by_region = {file.name.removesuffix("-20261001.geojson"): file for file in boundaries}
        boundaries = [by_region[region] for region in dict.fromkeys(regions)]
        if catalog_path.is_file():
            catalog = json.loads(catalog_path.read_text(encoding="utf-8"))
            coverage = {region: entry for region, entry in catalog["regions"].items() if region not in regions}

    sources = find_archives([RAW, *archives])
    print(f"Found {len(sources)} district ZIPs", flush=True)
    with ProcessPoolExecutor(max_workers=4) as executor:
        futures = [executor.submit(build_region, boundary, sources) for boundary in boundaries]
        results = [future.result() for future in futures]

    coverage.update((region, stats) for region, stats, _, _ in results if stats["areas"])
    if not coverage:
        raise ValueError(f"No {RELEASE} district ZIPs with {REFERENCE} prices found in {RAW}")
    pending_catalog = catalog_path.with_suffix(".tmp")
    write_json(pending_catalog, {"reference": REFERENCE, "regions": dict(sorted(coverage.items()))})
    pending_catalog.replace(catalog_path)
    print(f"{sum(row[2] for row in results):,} parcels, {sum(row[3] for row in results):,} 100 m cells")


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--archives", type=Path, action="append", default=[], help="Additional directory containing the official ZIPs")
    parser.add_argument("--regions", nargs="+", help="Rebuild selected map region IDs and preserve the other regions")
    args = parser.parse_args()
    build(args.archives, args.regions)
