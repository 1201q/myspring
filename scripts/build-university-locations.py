"""Build the university point dataset from the Ministry of Education's 2025-11-26 workbook."""

import argparse
import json
from pathlib import Path

from openpyxl import load_workbook


OUTPUT = Path(__file__).resolve().parents[1] / "frontend/public/data/universities.json"
REFERENCE_DATE = "2025-11-26"
# Education Ministry's October 2026 disclosure. The Mokpo and Changwon successor
# campuses already have rows at the same coordinates. The merged Wonkwang University
# publishes its address at 460 Iksan-daero, which also has an existing row.
REMOVED_CODES = {"0000402", "0000403", "0000428", "0000523", "0000562"}
UPDATED_CAMPUSES = {
    "0000001": ("강원대학교", "강릉캠퍼스"),
    "0000002": ("강원대학교", "원주캠퍼스"),
    "0000003": ("강원대학교", "춘천캠퍼스"),
    "0000004": ("강원대학교", "삼척캠퍼스"),
    "0003297": ("국립창원대학교", "거창캠퍼스"),
    "0003298": ("국립창원대학교", "남해캠퍼스"),
    "0003312": ("국립목포대학교", "담양캠퍼스"),
}


def build(source):
    workbook = load_workbook(source, read_only=True, data_only=True)
    locations = {}
    codes = set()
    try:
        rows = iter(workbook.active.values)
        headers = next(rows)
        for values in rows:
            row = dict(zip(headers, values))
            if row["학교구분"] not in {"대학", "전문대학"}:
                continue
            if row["학교상태"] not in {"기존", "신설"}:
                continue
            code = str(row["학교코드"] or "").strip()
            if code in REMOVED_CODES:
                continue
            name, campus = UPDATED_CAMPUSES.get(code, (row["학교명"], row["본분교"]))
            longitude, latitude = float(row["경도"]), float(row["위도"])
            if not code or code in codes or not name or not (124 <= longitude <= 132 and 33 <= latitude <= 39):
                raise ValueError(f"Invalid university record: {code} {name}")
            codes.add(code)
            locations.setdefault((longitude, latitude), []).append(
                {
                    "code": code,
                    "name": name.strip(),
                    "campus": (campus or "").strip(),
                    "level": (row["학제"] or "").strip(),
                    "address": (row["도로명 주소"] or "").strip(),
                }
            )
    finally:
        workbook.close()
    if not locations:
        raise ValueError("No university locations found")
    return [
        {
            "coordinates": list(coordinates),
            "schools": sorted(schools, key=lambda school: school["code"]),
        }
        for coordinates, schools in sorted(locations.items())
    ]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("workbook", type=Path)
    locations = build(parser.parse_args().workbook)
    with OUTPUT.open("w", encoding="utf-8", newline="\n") as file:
        file.write(f'{{"referenceDate":"{REFERENCE_DATE}","locations":[\n')
        file.write(",\n".join(json.dumps(location, ensure_ascii=False) for location in locations))
        file.write("\n]}\n")
    print(f"{sum(len(location['schools']) for location in locations)} entries at {len(locations)} locations")


if __name__ == "__main__":
    main()
