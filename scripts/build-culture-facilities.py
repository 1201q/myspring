"""Convert the Korea Culture Information Service Agency culture facilities CSV to local GeoJSON."""

import argparse
import csv
from datetime import datetime
import json
from math import isfinite
from pathlib import Path
from tempfile import NamedTemporaryFile


OUTPUT = Path(__file__).resolve().parents[1] / "frontend/public/data/culture-facilities.geojson"
COLUMNS = {
    "ID", "FCLTY_NM", "MLSFC_NM", "RDNMADR_NM", "LC_LO", "LC_LA", "BASE_DE",
    "TOTAR_VALUE", "FYER_UTILIIZA_NMPR_CO", "EFCTS_IDEX_VALUE",
}


def number(value):
    try:
        result = float(value.replace(",", ""))
    except ValueError:
        return None
    return result if isfinite(result) else None


def build(source, encoding):
    features = {}
    dates = set()
    missing_coordinates = 0
    with source.open(encoding=encoding, newline="") as file:
        rows = csv.DictReader(file)
        missing = COLUMNS.difference(rows.fieldnames or [])
        if missing:
            raise ValueError(f"Missing columns: {', '.join(sorted(missing))}")

        for line, record in enumerate(rows, start=2):
            row = {key: (record.get(key) or "").strip() for key in COLUMNS}
            facility_id, name = row["ID"], row["FCLTY_NM"]
            if not facility_id or not name:
                raise ValueError(f"Missing facility ID or name on line {line}")
            dates.add(datetime.strptime(row["BASE_DE"], "%Y%m%d").date().isoformat())
            longitude, latitude = number(row["LC_LO"]), number(row["LC_LA"])
            if longitude is None or latitude is None or not (124 <= longitude <= 132 and 33 <= latitude <= 39.5):
                missing_coordinates += 1
                continue

            properties = {"name": name, "category": row["MLSFC_NM"]}
            if row["RDNMADR_NM"]:
                properties["address"] = row["RDNMADR_NM"]
            for field, column in (
                ("area", "TOTAR_VALUE"),
                ("visitors", "FYER_UTILIIZA_NMPR_CO"),
                ("index", "EFCTS_IDEX_VALUE"),
            ):
                value = number(row[column])
                if value is not None and value >= 0:
                    properties[field] = value
            feature = {
                "type": "Feature",
                "id": facility_id,
                "geometry": {"type": "Point", "coordinates": [longitude, latitude]},
                "properties": properties,
            }
            if facility_id in features and features[facility_id] != feature:
                raise ValueError(f"Conflicting records for facility ID {facility_id} on line {line}")
            features[facility_id] = feature

    if not features or len(dates) != 1:
        raise ValueError("Expected culture facilities with one common reference date")
    return {
        "type": "FeatureCollection",
        "referenceDate": dates.pop(),
        "features": [features[key] for key in sorted(features)],
    }, missing_coordinates


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path, help="Downloaded culture facilities CSV")
    parser.add_argument("--encoding", help="CSV encoding (auto-detects UTF-8 or CP949 by default)")
    args = parser.parse_args()
    if args.encoding:
        data, missing_coordinates = build(args.csv, args.encoding)
    else:
        try:
            data, missing_coordinates = build(args.csv, "utf-8-sig")
        except UnicodeDecodeError:
            data, missing_coordinates = build(args.csv, "cp949")

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(mode="w", encoding="utf-8", dir=OUTPUT.parent, delete=False) as file:
        temporary = Path(file.name)
        json.dump(data, file, ensure_ascii=False, separators=(",", ":"))
    temporary.replace(OUTPUT)
    print(f'{len(data["features"]):,} facilities as of {data["referenceDate"]} ({missing_coordinates:,} rows without usable coordinates)')
    print(OUTPUT)


if __name__ == "__main__":
    main()
