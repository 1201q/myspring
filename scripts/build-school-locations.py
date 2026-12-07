"""Convert the public Korean school locations CSV into the map's GeoJSON snapshot."""

import argparse
import csv
from datetime import date
import json
from pathlib import Path


OUTPUT = Path(__file__).resolve().parents[1] / "frontend/public/data/schools.geojson"
LEVELS = {"초등학교", "중학교", "고등학교"}


def build(source, encoding):
    features = {}
    reference_dates = set()
    with source.open(encoding=encoding, newline="") as file:
        for line, row in enumerate(csv.DictReader(file), start=2):
            if row["운영상태"].strip() != "운영" or row["학교급구분"].strip() not in LEVELS:
                continue
            school_id = row["학교ID"].strip()
            name = row["학교명"].strip()
            longitude, latitude = float(row["경도"]), float(row["위도"])
            if not school_id or not name or not (124 <= longitude <= 132 and 33 <= latitude <= 39):
                raise ValueError(f"Invalid school ID, name or coordinates on CSV line {line}")
            if school_id in features:
                raise ValueError(f"Duplicate school ID {school_id} on CSV line {line}")
            reference_dates.add(date.fromisoformat(row["데이터기준일자"].strip()))
            features[school_id] = {
                "type": "Feature",
                "id": school_id,
                "geometry": {"type": "Point", "coordinates": [longitude, latitude]},
                "properties": {"name": name, "level": row["학교급구분"].strip()},
            }
    if not features or len(reference_dates) != 1:
        raise ValueError("Expected school locations with one common reference date")
    return reference_dates.pop().isoformat(), features


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("csv", type=Path, help="Downloaded school locations CSV")
    parser.add_argument("--encoding", default="cp949", help="CSV encoding (default: cp949)")
    args = parser.parse_args()
    reference_date, features = build(args.csv, args.encoding)

    with OUTPUT.open("w", encoding="utf-8", newline="\n") as file:
        file.write(f'{{"type":"FeatureCollection","referenceDate":"{reference_date}","features":[\n')
        file.write(",\n".join(
            json.dumps(features[school_id], ensure_ascii=False, separators=(",", ":"))
            for school_id in sorted(features)
        ))
        file.write("\n]}\n")
    print(f"{len(features):,} schools as of {reference_date}: {OUTPUT}")


if __name__ == "__main__":
    main()
