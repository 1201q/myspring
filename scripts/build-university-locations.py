"""Build the university point dataset from the MOE workbook and Academyinfo enrollment stats."""

import argparse
import json
from pathlib import Path
import re
import xml.etree.ElementTree as ET
import zipfile


OUTPUT = Path(__file__).resolve().parents[1] / "frontend/public/data/universities.json"
REFERENCE_DATE = "2025-11-26"
XLSX_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
CELL_COL_RE = re.compile(r"([A-Z]+)")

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


def col_to_index(col):
    idx = 0
    for ch in col:
        idx = idx * 26 + (ord(ch) - ord("A") + 1)
    return idx - 1


def iter_xlsx_dicts(path):
    with zipfile.ZipFile(path) as archive:
        shared = []
        if "xl/sharedStrings.xml" in archive.namelist():
            root = ET.fromstring(archive.read("xl/sharedStrings.xml"))
            for si in root.findall(f"{{{XLSX_NS}}}si"):
                shared.append("".join(t.text or "" for t in si.iter(f"{{{XLSX_NS}}}t")))

        headers = None
        with archive.open("xl/worksheets/sheet1.xml") as sheet:
            for _, elem in ET.iterparse(sheet, events=("end",)):
                if elem.tag != f"{{{XLSX_NS}}}row":
                    continue
                values = []
                for cell in elem.findall(f"{{{XLSX_NS}}}c"):
                    ref = cell.get("r") or ""
                    match = CELL_COL_RE.match(ref)
                    col_idx = col_to_index(match.group(1)) if match else len(values)
                    while len(values) < col_idx:
                        values.append("")
                    cell_type = cell.get("t")
                    if cell_type == "inlineStr":
                        val = "".join(t.text or "" for t in cell.iter(f"{{{XLSX_NS}}}t"))
                    else:
                        v = cell.find(f"{{{XLSX_NS}}}v")
                        if v is None or v.text is None:
                            val = ""
                        elif cell_type == "s":
                            val = shared[int(v.text)]
                        else:
                            val = v.text
                    values.append(val)
                elem.clear()
                if headers is None:
                    headers = [h.strip() for h in values]
                else:
                    if len(values) < len(headers):
                        values.extend([""] * (len(headers) - len(values)))
                    yield dict(zip(headers, values))


def parse_non_negative_int(value):
    text = str(value or "").strip().replace(",", "")
    if not text:
        return None
    number = int(round(float(text)))
    return number if number >= 0 else None


def normalize_homepage(value):
    text = str(value or "").strip()
    if not text or text in {"-", "없음", "해당없음"}:
        return ""
    if not text.startswith(("http://", "https://")):
        return f"https://{text}"
    return text


def load_academyinfo_stats(paths, stats_year):
    by_code = {}
    target_year = str(stats_year)
    for path in paths:
        for row in iter_xlsx_dicts(path):
            if str(row.get("공시연도") or "").strip() != target_year:
                continue
            code = str(row.get("학교코드") or "").strip().zfill(7)
            if not code:
                continue
            in_stud = parse_non_negative_int(row.get("재학생(정원내)"))
            out_stud = parse_non_negative_int(row.get("재학생(정원외)"))
            in_enr = parse_non_negative_int(row.get("재적학생(정원내)"))
            out_enr = parse_non_negative_int(row.get("재적학생(정원외)"))
            students = (in_stud or 0) + (out_stud or 0) if (in_stud is not None or out_stud is not None) else None
            enrolled = (in_enr or 0) + (out_enr or 0) if (in_enr is not None or out_enr is not None) else None
            by_code[code] = {
                "students": students,
                "enrolled": enrolled,
                "quota": parse_non_negative_int(row.get("입학정원(학부)")),
                "faculty": parse_non_negative_int(row.get("전임교원수(학부+대학원)")),
            }
    return by_code


def build(source, stats_paths, stats_year):
    stats = load_academyinfo_stats(stats_paths, stats_year) if stats_paths else {}
    locations = {}
    codes = set()
    matched = 0

    for row in iter_xlsx_dicts(source):
        if row.get("학교구분") not in {"대학", "전문대학"}:
            continue
        if row.get("학교상태") not in {"기존", "신설"}:
            continue
        code = str(row.get("학교코드") or "").strip().zfill(7)
        if code in REMOVED_CODES:
            continue
        name, campus = UPDATED_CAMPUSES.get(code, (row.get("학교명", ""), row.get("본분교", "")))
        longitude, latitude = float(row["경도"]), float(row["위도"])
        if not code or code in codes or not name or not (124 <= longitude <= 132 and 33 <= latitude <= 39):
            raise ValueError(f"Invalid university record: {code} {name}")
        codes.add(code)

        entry = {
            "code": code,
            "name": name.strip(),
            "campus": (campus or "").strip(),
            "level": (row.get("학제") or "").strip(),
            "address": (row.get("도로명 주소") or "").strip(),
        }
        foundation = (row.get("설립구분") or "").strip()
        if foundation:
            entry["foundation"] = foundation
        founded = (row.get("학교개교일") or "").strip()
        if founded:
            entry["founded"] = founded
        homepage = normalize_homepage(row.get("학교홈페이지"))
        if homepage:
            entry["homepage"] = homepage

        stat = stats.get(code)
        if stat is not None:
            matched += 1
            for field in ("students", "enrolled", "quota", "faculty"):
                if stat[field] is not None:
                    entry[field] = stat[field]

        locations.setdefault((longitude, latitude), []).append(entry)

    if not locations:
        raise ValueError("No university locations found")
    return (
        [
            {
                "coordinates": list(coordinates),
                "schools": sorted(schools, key=lambda school: school["code"]),
            }
            for coordinates, schools in sorted(locations.items())
        ],
        len(codes),
        matched,
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("workbook", type=Path, help="MOE university coordinates workbook (.xlsx)")
    parser.add_argument(
        "--stats",
        nargs="*",
        type=Path,
        default=[],
        help="Academyinfo enrollment workbooks (e.g. CMN81_019.xlsx, CMN81_020.xlsx)",
    )
    parser.add_argument(
        "--stats-year",
        type=int,
        default=2026,
        help="Academyinfo disclosure year to extract (default: 2026)",
    )
    args = parser.parse_args()
    locations, total_schools, matched = build(args.workbook, args.stats, args.stats_year)

    header = {"referenceDate": REFERENCE_DATE}
    if args.stats:
        header["statsYear"] = args.stats_year

    with OUTPUT.open("w", encoding="utf-8", newline="\n") as file:
        prefix = json.dumps(header, ensure_ascii=False, separators=(",", ":"))[:-1]
        file.write(f'{prefix},"locations":[\n')
        file.write(",\n".join(json.dumps(location, ensure_ascii=False) for location in locations))
        file.write("\n]}\n")

    stats_note = ""
    if args.stats:
        pct = matched / total_schools * 100
        stats_note = f", Academyinfo matched {matched}/{total_schools} ({pct:.1f}%)"
    print(f"{total_schools} entries at {len(locations)} locations{stats_note}: {OUTPUT}")


if __name__ == "__main__":
    main()
