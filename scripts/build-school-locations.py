"""Build the national K-12 school GeoJSON snapshot with basic metadata and Schoolinfo stats."""

import argparse
from collections import defaultdict
import csv
from datetime import date
import json
from pathlib import Path


OUTPUT = Path(__file__).resolve().parents[1] / "frontend/public/data/schools.geojson"
LEVELS = {"초등학교", "중학교", "고등학교"}
SCHOOLINFO_LEVELS = {"02": "초등학교", "03": "중학교", "04": "고등학교"}

FIELD_ALIASES = {
    "school_id": ("학교ID", "SCHOOL_ID"),
    "name": ("학교명", "SCHOOL_NM"),
    "level": ("학교급구분", "SCHOOL_SE"),
    "status": ("운영상태", "OPER_STTUS"),
    "foundation": ("설립형태", "FOND_TYPE"),
    "branch": ("본교분교구분", "BNHH_SE"),
    "founded": ("설립일자", "FOND_DATE"),
    "road_address": ("소재지도로명주소", "RDNMADR"),
    "lot_address": ("소재지지번주소", "LNMADR"),
    "sido_office": ("시도교육청명", "CDDC_NM"),
    "edu_office": ("교육지원청명", "EDC_SPORT_NM"),
    "longitude": ("경도", "LONGITUDE"),
    "latitude": ("위도", "LATITUDE"),
    "reference_date": ("데이터기준일자", "REFERENCE_DATE"),
}


def pick_field(row, key):
    for name in FIELD_ALIASES[key]:
        if name in row and row[name] is not None:
            return str(row[name]).strip()
    return ""


def iter_location_rows(paths, encoding):
    for path in paths:
        if path.suffix.lower() == ".json":
            payload = json.loads(path.read_text(encoding="utf-8"))
            rows = payload if isinstance(payload, list) else payload.get("records", [])
            for index, row in enumerate(rows, start=1):
                yield f"{path.name}#{index}", row
        else:
            with path.open(encoding=encoding, newline="") as file:
                for line, row in enumerate(csv.DictReader(file), start=2):
                    yield f"{path.name}:{line}", row


def load_schoolinfo_stats(paths):
    by_level_name = defaultdict(list)
    for path in paths:
        payload = json.loads(path.read_text(encoding="utf-8"))
        for row in payload.get("list") or []:
            level = SCHOOLINFO_LEVELS.get(str(row.get("SCHUL_KND_SC_CODE") or "").strip())
            name = str(row.get("SCHUL_NM") or "").strip()
            if level and name:
                by_level_name[(level, name)].append(row)
    return by_level_name


def match_schoolinfo(row, candidates):
    if not candidates:
        return None
    if len(candidates) == 1:
        return candidates[0]

    edu_office = pick_field(row, "edu_office")
    sido_office = pick_field(row, "sido_office")
    address = f"{pick_field(row, 'road_address')} {pick_field(row, 'lot_address')}"
    foundation = pick_field(row, "foundation")
    branch_flag = "Y" if pick_field(row, "branch") == "분교" else "N"

    current = candidates
    predicates = [
        lambda c: str(c.get("JU_ORG_NM") or "").strip() == edu_office,
        lambda c: bool(c.get("ADRCD_NM")) and all(tok in address for tok in str(c["ADRCD_NM"]).split()),
        lambda c: bool(c.get("ADRCD_NM")) and all(tok in address for tok in str(c["ADRCD_NM"]).split()[1:]),
        lambda c: str(c.get("ATPT_OFCDC_ORG_NM") or "").strip() == sido_office,
        lambda c: str(c.get("FOND_SC_CODE") or "").strip() == foundation,
        lambda c: str(c.get("BNHH_YN") or "").strip() == branch_flag,
    ]
    for predicate in predicates:
        narrowed = [c for c in current if predicate(c)]
        if len(narrowed) == 1:
            return narrowed[0]
        if narrowed:
            current = narrowed
    return None


def parse_non_negative_int(value):
    if value is None or value == "":
        return None
    number = int(round(float(value)))
    return number if number >= 0 else None


def build(sources, encoding, schoolinfo_paths):
    features = {}
    reference_dates = set()
    schoolinfo = load_schoolinfo_stats(schoolinfo_paths)
    matched = 0
    ambiguous = 0

    for label, row in iter_location_rows(sources, encoding):
        level = pick_field(row, "level")
        if pick_field(row, "status") != "운영" or level not in LEVELS:
            continue
        school_id = pick_field(row, "school_id")
        name = pick_field(row, "name")
        longitude = float(pick_field(row, "longitude"))
        latitude = float(pick_field(row, "latitude"))
        if not school_id or not name or not (124 <= longitude <= 132 and 33 <= latitude <= 39):
            raise ValueError(f"Invalid school ID, name or coordinates at {label}")
        if school_id in features:
            raise ValueError(f"Duplicate school ID {school_id} at {label}")
        reference_dates.add(date.fromisoformat(pick_field(row, "reference_date")))

        props = {"name": name, "level": level}
        foundation = pick_field(row, "foundation")
        if foundation:
            props["foundation"] = foundation
        branch = pick_field(row, "branch")
        if branch and branch != "본교":
            props["branch"] = branch
        address = pick_field(row, "road_address") or pick_field(row, "lot_address")
        if address:
            props["address"] = address
        founded = pick_field(row, "founded")
        if founded:
            props["founded"] = founded

        if schoolinfo:
            candidates = schoolinfo.get((level, name), [])
            stat = match_schoolinfo(row, candidates)
            if stat is not None:
                matched += 1
                hs_type = str(stat.get("HS_KND_SC_NM") or "").strip()
                if level == "고등학교" and hs_type:
                    props["highSchoolType"] = hs_type
                if str(stat.get("PBAN_EXCP_YN") or "").strip() != "Y":
                    students = parse_non_negative_int(stat.get("COL_S_SUM"))
                    classes = parse_non_negative_int(stat.get("COL_C_SUM"))
                    teachers = parse_non_negative_int(stat.get("TEACH_CNT"))
                    if students is not None:
                        props["students"] = students
                    if classes is not None:
                        props["classes"] = classes
                    if teachers is not None:
                        props["teachers"] = teachers
            elif len(candidates) > 1:
                ambiguous += 1

        features[school_id] = {
            "type": "Feature",
            "id": school_id,
            "geometry": {"type": "Point", "coordinates": [longitude, latitude]},
            "properties": props,
        }

    if not features or len(reference_dates) != 1:
        raise ValueError("Expected school locations with one common reference date")
    return reference_dates.pop().isoformat(), features, matched, ambiguous


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "sources",
        nargs="+",
        type=Path,
        help="Downloaded school locations CSV or data.go.kr standard.json page files",
    )
    parser.add_argument("--encoding", default="cp949", help="CSV encoding (default: cp949)")
    parser.add_argument(
        "--schoolinfo",
        nargs="*",
        type=Path,
        default=[],
        help="Schoolinfo APITYPE=09 JSON files (elementary/middle/high)",
    )
    parser.add_argument(
        "--stats-year",
        type=int,
        default=None,
        help="Schoolinfo disclosure year (e.g. 2026) when --schoolinfo is supplied",
    )
    args = parser.parse_args()
    reference_date, features, matched, ambiguous = build(args.sources, args.encoding, args.schoolinfo)

    header = {"type": "FeatureCollection", "referenceDate": reference_date}
    if args.schoolinfo and args.stats_year:
        header["statsYear"] = args.stats_year

    with OUTPUT.open("w", encoding="utf-8", newline="\n") as file:
        prefix = json.dumps(header, ensure_ascii=False, separators=(",", ":"))[:-1]
        file.write(f'{prefix},"features":[\n')
        file.write(
            ",\n".join(
                json.dumps(features[school_id], ensure_ascii=False, separators=(",", ":"))
                for school_id in sorted(features)
            )
        )
        file.write("\n]}\n")

    stats_note = ""
    if args.schoolinfo:
        pct = matched / len(features) * 100
        stats_note = f", Schoolinfo matched {matched:,}/{len(features):,} ({pct:.2f}%, ambiguous={ambiguous})"
    print(f"{len(features):,} schools as of {reference_date}{stats_note}: {OUTPUT}")


if __name__ == "__main__":
    main()
