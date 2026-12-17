"""Build regional map overlays from the 2026-11-11 EUM nationwide zoning SHP.

Requires pyshp, pyproj and Shapely. Save the official release at
data/zoning/national/eum-land-zones-20261111.zip before running.
"""

import argparse
import gzip
import hashlib
import json
import re
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor, as_completed
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

import shapefile
from pyproj import CRS, Transformer
from shapely import difference, intersection, make_valid, orient_polygons, set_precision, transform, union_all
from shapely.errors import GEOSException
from shapely.geometry import MultiPolygon, Polygon, mapping, shape
from shapely.strtree import STRtree


ROOT = Path(__file__).resolve().parents[1]
INPUT = ROOT / "data/zoning/national/eum-land-zones-20261111.zip"
PUBLIC = ROOT / "frontend/public/data"
OUTPUT = PUBLIC / "land-zones/korea-20261111"
SOURCE = "https://www.eum.go.kr/web/op/sv/svItemDet.jsp?dataCd=004&dataTypeCd=SHP"
LAYER_KINDS = {"112": "management", "113": "agriculture", "114": "conservation"}
URBAN_KINDS = {"1": "residential", "2": "commercial", "3": "industrial", "4": "green"}
TO_WGS84 = Transformer.from_crs(5174, 4326, always_xy=True).transform
TO_SOURCE = Transformer.from_crs(4326, 5174, always_xy=True).transform
MERGED_PROVINCES = {"jeonnamgwangju": {"12", "29", "46"}, "gangwon": {"42", "51"}, "jeonbuk": {"45", "52"}}


def polygon_parts(geometry):
    if geometry.geom_type == "Polygon" and not geometry.is_empty:
        yield geometry
    elif geometry.geom_type in {"MultiPolygon", "GeometryCollection"}:
        for part in geometry.geoms:
            yield from polygon_parts(part)


def urban_kind(primary_code, attribute_code):
    for code in (attribute_code, primary_code):
        if code.startswith("UQA") and code[3:4] in URBAN_KINDS:
            return URBAN_KINDS[code[3:4]]
    return "other" if primary_code.startswith("UQA") or attribute_code.startswith("UQA") else None


def load_provinces(members):
    polygons = []
    kinds = []
    counts = Counter()
    excluded = Counter()
    with ZipFile(INPUT) as bundle:
        for member in members:
            with ZipFile(BytesIO(bundle.read(member))) as province:
                parts = {Path(name).name.lower(): name for name in province.namelist()}
                for code in ("111", *LAYER_KINDS):
                    stem = f"klip_c_uq{code}"
                    if f"{stem}.shp" not in parts:
                        continue
                    wkt = province.read(parts[f"{stem}.prj"]).decode("ascii")
                    crs = CRS.from_wkt(wkt)
                    if crs.to_epsg() != 5174 and not re.search(
                        r'AUTHORITY\["EPSG",\s*"5174"\]\s*\]\s*$', wkt
                    ):
                        raise ValueError(f"Unexpected CRS in {member}/{stem}: {crs}")
                    with shapefile.Reader(
                        shp=BytesIO(province.read(parts[f"{stem}.shp"])),
                        dbf=BytesIO(province.read(parts[f"{stem}.dbf"])),
                        encoding="cp949",
                    ) as reader:
                        fields = [field.name for field in reader.fields[1:]]
                        names = {field.lower(): field for field in fields}
                        selected = [names[key] for key in ("lclas_cl", "atrb_se")] if code == "111" else []
                        for item in reader.iterShapeRecords(fields=selected or None):
                            kind = LAYER_KINDS.get(code)
                            if code == "111":
                                primary = item.record[names["lclas_cl"]]
                                attribute = item.record[names["atrb_se"]]
                                kind = urban_kind(primary, attribute)
                                if kind is None:
                                    excluded[attribute or primary or "empty"] += 1
                                    continue
                            geometry = shape(item.shape.__geo_interface__)
                            if not geometry.is_valid:
                                geometry = make_valid(geometry)
                            counts[kind] += 1
                            for part in polygon_parts(geometry):
                                # The public map is an overview. Reduce vertices before spatial joins.
                                simplified = part.simplify(3, preserve_topology=True)
                                polygons.append(simplified)
                                kinds.append(kind)
    return polygons, kinds, counts, excluded


def clip_by_kind(boundary, geometries, kinds, index):
    groups = defaultdict(list)
    for i in index.query(boundary, predicate="intersects"):
        try:
            clipped = intersection(geometries[i], boundary)
        except GEOSException:
            clipped = intersection(geometries[i], boundary, grid_size=0.01)
        groups[kinds[i]].extend(polygon_parts(clipped))
    return {kind: union_all(parts, grid_size=0.01) for kind, parts in groups.items()}


def encode_features(groups, tolerance):
    features = []
    for kind, geometry in groups.items():
        parts = list(polygon_parts(geometry.simplify(tolerance, preserve_topology=True)))
        if not parts:
            continue
        projected = transform(MultiPolygon(parts), TO_WGS84, interleaved=False)
        if not projected.is_valid:
            projected = make_valid(projected, method="structure", keep_collapsed=False)
        projected = transform(set_precision(projected, 0.000001), lambda xy: xy.round(6))
        if projected.is_empty:
            continue
        if not projected.is_valid:
            projected = MultiPolygon(list(polygon_parts(make_valid(projected))))
        if not projected.is_valid or projected.is_empty:
            raise ValueError(f"Invalid output geometry for {kind}")
        features.append({
            "type": "Feature",
            "geometry": mapping(orient_polygons(projected)),
            "properties": {"kind": kind},
        })
    return features


def display_geometry(value, overview):
    tolerance = 0.0004 if overview else 0.00008
    minimum_area = 0.00000015 if overview else 0.000000006
    simplified = shape(value).simplify(tolerance, preserve_topology=True)
    polygons = list(polygon_parts(simplified))
    visible = [polygon for polygon in polygons if polygon.area >= minimum_area]
    if not visible:
        visible = [max(polygons, key=lambda polygon: polygon.area)]
    cleaned = MultiPolygon([
        Polygon(polygon.exterior, [ring for ring in polygon.interiors if Polygon(ring).area >= minimum_area])
        for polygon in visible
    ])
    if not cleaned.is_valid:
        # Filling tiny holes may engulf another island belonging to the same zone.
        cleaned = make_valid(cleaned, method="structure", keep_collapsed=False)
    rounded = transform(set_precision(cleaned, 0.00001), lambda xy: xy.round(5))
    if rounded.is_empty:
        return None
    if not rounded.is_valid:
        rounded = MultiPolygon(list(polygon_parts(make_valid(rounded))))
    return mapping(orient_polygons(rounded)) if not rounded.is_empty else None


def resolve_urban_fallback(features, overview):
    if not any(feature["properties"]["kind"] == "other" for feature in features):
        return features

    known = [feature for feature in features if feature["properties"]["kind"] != "other"]
    if not known:
        return features

    # General urban boundaries such as UQA01X can contain many specified zones.
    # Keep their unspecialized area only where no more specific zone is mapped.
    index = STRtree([shape(feature["geometry"]) for feature in known])
    minimum_area = 0.00000015 if overview else 0.000000006
    for feature in features:
        if feature["properties"]["kind"] != "other":
            continue
        area = shape(feature["geometry"])
        overlaps = index.query(area, predicate="intersects")
        if not overlaps.size:
            known.append(feature)
            continue
        covered = union_all(index.geometries[overlaps], grid_size=0.00001)
        remaining = difference(area, covered, grid_size=0.00001)
        polygons = [polygon for polygon in polygon_parts(remaining) if polygon.area >= minimum_area]
        if polygons:
            geometry = transform(MultiPolygon(polygons), lambda xy: xy.round(5))
            known.append({**feature, "geometry": mapping(orient_polygons(geometry))})
    return known


def write_display_area(path, display_features):
    display_features = resolve_urban_fallback(display_features, path.stem == "overview")
    encoded = (json.dumps(
        {"type": "FeatureCollection", "features": display_features}, ensure_ascii=False, separators=(",", ":")
    ) + "\n").encode()
    compressed = gzip.compress(encoded, compresslevel=6, mtime=0)
    path.with_suffix(".geojson.gz").write_bytes(compressed)
    return {
        "bytes": len(compressed),
        "uncompressedBytes": len(encoded),
        "kinds": sorted({f["properties"]["kind"] for f in display_features}),
    }


def write_area(path, features):
    display_features = []
    for feature in features:
        geometry = display_geometry(feature["geometry"], path.stem == "overview")
        if geometry:
            display_features.append({**feature, "geometry": geometry})
    return write_display_area(path, display_features)


def build_region(region, members):
    geometry, kinds, counts, excluded = load_provinces(members)
    if not geometry:
        raise ValueError(f"Province files contain no zoning polygons: {region}")
    index = STRtree(geometry)
    path = PUBLIC / "sigungu" / f"{region}-20261001.geojson"
    districts = json.loads(path.read_text(encoding="utf-8"))["features"]
    directory = OUTPUT / region
    directory.mkdir(parents=True, exist_ok=True)
    overview = []
    areas = {}
    for district in districts:
        props = district["properties"]
        boundary = make_valid(transform(shape(district["geometry"]), TO_SOURCE, interleaved=False))
        groups = clip_by_kind(boundary, geometry, kinds, index)
        areas[props["code"]] = write_area(directory / f'{props["code"]}.geojson', encode_features(groups, 3))
        if props["kind"] != "si":
            overview.extend(encode_features(groups, 20))
    areas["overview"] = write_area(directory / "overview.geojson", overview)
    print(region, len(areas) - 1, "areas;", sum(counts.values()), "source shapes", flush=True)
    return region, {"sourceRecords": counts, "excludedUrbanCodes": excluded, "areas": areas}


def build(workers, only_regions):
    region_boundaries = json.loads((PUBLIC / "regions-20261001.geojson").read_text(encoding="utf-8"))
    jobs = []
    with ZipFile(INPUT) as bundle:
        members = [(re.search(r"_(\d{2})000\.zip$", name), name) for name in bundle.namelist()]
        for feature in region_boundaries["features"]:
            region = feature["properties"]["id"]
            if only_regions and region not in only_regions:
                continue
            districts = json.loads(
                (PUBLIC / "sigungu" / f"{region}-20261001.geojson").read_text(encoding="utf-8")
            )
            prefixes = MERGED_PROVINCES.get(region, {f["properties"]["code"][:2] for f in districts["features"]})
            selected = [name for match, name in members if match and match[1] in prefixes]
            if not selected:
                raise ValueError(f"No province archive for {region}")
            jobs.append((region, selected))
    unknown = set(only_regions or ()) - {region for region, _ in jobs}
    if unknown:
        raise ValueError(f"Unknown region IDs: {', '.join(sorted(unknown))}")
    failures = []
    results = {}
    with ProcessPoolExecutor(max_workers=workers) as pool:
        tasks = {pool.submit(build_region, region, selected): region for region, selected in jobs}
        for task in as_completed(tasks):
            try:
                region, result = task.result()
                results[region] = result
            except Exception as error:
                failures.append(tasks[task])
                print(f"{tasks[task]}: {error}", flush=True)
    if failures:
        raise RuntimeError(f"Could not build: {', '.join(failures)}")
    if only_regions and (OUTPUT / "source.json").exists():
        previous = json.loads((OUTPUT / "source.json").read_text(encoding="utf-8"))
        results = {**previous["regions"], **results}
    with INPUT.open("rb") as archive:
        checksum = hashlib.file_digest(archive, "sha256").hexdigest()
    manifest = {
        "publisher": "Ministry of Land, Infrastructure and Transport",
        "source": SOURCE,
        "license": "KOGL attribution",
        "fileDate": "2026-11-11",
        "sourceCrs": "EPSG:5174",
        "otherUrbanPolicy": "outside classified zones only",
        "sourceArchiveSha256": checksum,
        "regions": results,
    }
    (OUTPUT / "source.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--workers", type=int, default=3)
    parser.add_argument("--regions", nargs="+")
    args = parser.parse_args()
    build(args.workers, args.regions)
