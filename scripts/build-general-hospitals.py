"""Build the national general & tertiary hospital GeoJSON snapshot from HIRA open data."""

import argparse
import csv
from datetime import datetime
import hashlib
import io
import json
from pathlib import Path
import re
from tempfile import NamedTemporaryFile
from urllib.parse import urlparse
import zipfile


OUTPUT = Path(__file__).resolve().parents[1] / "frontend/public/data/hospitals.geojson"
TARGET_GRADES = {"상급종합", "종합병원"}

INPATIENT_BED_COLUMNS = (
    "일반입원실상급병상수",
    "일반입원실일반병상수",
    "성인중환자병상수",
    "소아중환자병상수",
    "신생아중환자병상수",
    "정신과폐쇄상급병상수",
    "정신과폐쇄일반병상수",
    "정신과개방상급병상수",
    "정신과개방일반병상수",
    "격리병실병상수",
    "무균치료실병상수",
)

SPECIALIST_COLUMNS = (
    "의과전문의 인원수",
    "치과전문의 인원수",
    "한방전문의 인원수",
)


def decode_zip_name(name: str) -> str:
    try:
        return name.encode("cp437").decode("cp949")
    except Exception:
        return name


def decode_text(raw: bytes, encoding: str | None = None) -> str:
    if encoding:
        return raw.decode(encoding)
    for candidate in ("utf-8-sig", "cp949", "euc-kr"):
        try:
            text = raw.decode(candidate)
            if "요양기관명" in text[:400] or "암호화요양기호" in text[:400]:
                return text
        except UnicodeDecodeError:
            continue
    return raw.decode("utf-8-sig")


def read_rows_from_zip(zip_path: Path):
    with zipfile.ZipFile(zip_path) as zf:
        hosp_info = None
        fac_info = None
        for info in zf.infolist():
            name = decode_zip_name(info.filename)
            if name.startswith("1.") and name.lower().endswith(".csv"):
                hosp_info = info
            elif name.startswith("3.") and name.lower().endswith(".csv"):
                fac_info = info
        if hosp_info is None:
            raise ValueError("HIRA zip does not contain 1.병원정보서비스 CSV")
        ref_match = re.search(r"(20\d{2})\.(\d{1,2})", decode_zip_name(hosp_info.filename))
        reference_date = (
            f"{ref_match.group(1)}-{int(ref_match.group(2)):02d}" if ref_match else None
        )
        hospitals = list(csv.DictReader(io.StringIO(decode_text(zf.read(hosp_info)))))
        facilities = (
            list(csv.DictReader(io.StringIO(decode_text(zf.read(fac_info)))))
            if fac_info is not None
            else []
        )
        return hospitals, facilities, reference_date


def parse_int(value) -> int | None:
    text = str(value or "").strip().replace(",", "")
    if not text:
        return None
    try:
        number = int(round(float(text)))
    except ValueError:
        return None
    return number if number >= 0 else None


def normalize_date(value) -> str | None:
    text = str(value or "").strip()
    if not text:
        return None
    for fmt in ("%Y-%m-%d", "%Y%m%d", "%Y.%m.%d"):
        try:
            return datetime.strptime(text, fmt).date().isoformat()
        except ValueError:
            continue
    return None


def normalize_homepage(value) -> str | None:
    text = str(value or "").strip()
    if not text or text in {"-", "없음"}:
        return None
    if not re.match(r"^https?://", text, re.I):
        text = f"https://{text}"
    parsed = urlparse(text)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc or "." not in parsed.netloc:
        return None
    return text


def clean_address(value) -> str:
    text = re.sub(r"\s+", " ", str(value or "").strip())
    return re.sub(r",\s*\(([^)]+)\)$", r" (\1)", text)


def stable_id(code: str) -> str:
    return "h-" + hashlib.sha256(code.encode("utf-8")).hexdigest()[:12]


def build(hospitals, facilities, reference_date: str):
    fac_by_code = {}
    for row in facilities:
        code = (row.get("암호화요양기호") or "").strip()
        if code:
            fac_by_code[code] = row

    features = {}
    missing_coordinates = 0
    matched_facilities = 0

    for idx, row in enumerate(hospitals, start=2):
        grade = (row.get("종별코드명") or "").strip()
        if grade not in TARGET_GRADES:
            continue
        code = (row.get("암호화요양기호") or "").strip()
        name = (row.get("요양기관명") or "").strip()
        if not code or not name:
            raise ValueError(f"Missing hospital code or name on line {idx}")

        try:
            longitude = round(float(str(row.get("좌표(X)") or "").strip()), 6)
            latitude = round(float(str(row.get("좌표(Y)") or "").strip()), 6)
        except ValueError:
            missing_coordinates += 1
            continue
        if not (124.0 <= longitude <= 132.0 and 33.0 <= latitude <= 39.5):
            missing_coordinates += 1
            continue

        feature_id = stable_id(code)
        if feature_id in features:
            raise ValueError(f"Duplicate hospital identifier {code} on line {idx}")

        props: dict = {"name": name, "grade": grade}
        address = clean_address(row.get("주소"))
        if address:
            props["address"] = address
        opened = normalize_date(row.get("개설일자"))
        if opened:
            props["opened"] = opened

        doctors = parse_int(row.get("총의사수"))
        if doctors is not None:
            props["doctors"] = doctors

        spec_values = [parse_int(row.get(col)) for col in SPECIALIST_COLUMNS]
        if any(v is not None for v in spec_values):
            props["specialists"] = sum(v or 0 for v in spec_values)

        homepage = normalize_homepage(row.get("병원홈페이지"))
        if homepage:
            props["homepage"] = homepage

        fac = fac_by_code.get(code)
        if fac is not None:
            matched_facilities += 1
            establishment = (fac.get("설립구분코드명") or "").strip()
            if establishment:
                props["establishment"] = establishment
            bed_values = [parse_int(fac.get(col)) for col in INPATIENT_BED_COLUMNS]
            if any(v is not None for v in bed_values):
                beds = sum(v or 0 for v in bed_values)
                if beds > 0:
                    props["beds"] = beds
            er_beds = parse_int(fac.get("응급실병상수"))
            if er_beds is not None and er_beds > 0:
                props["erBeds"] = er_beds

        features[feature_id] = {
            "type": "Feature",
            "id": feature_id,
            "geometry": {"type": "Point", "coordinates": [longitude, latitude]},
            "properties": props,
        }

    if not features:
        raise ValueError("No general hospitals found in source data")

    ordered = sorted(
        features.values(),
        key=lambda f: (
            0 if f["properties"]["grade"] == "상급종합" else 1,
            f["properties"]["name"],
            f["id"],
        ),
    )
    return {
        "type": "FeatureCollection",
        "referenceDate": reference_date,
        "features": ordered,
    }, missing_coordinates, matched_facilities


def write_geojson(output: Path, payload: dict):
    output.parent.mkdir(parents=True, exist_ok=True)
    header = {k: v for k, v in payload.items() if k != "features"}
    with NamedTemporaryFile(
        mode="w", encoding="utf-8", newline="\n", dir=output.parent, delete=False
    ) as file:
        temporary = Path(file.name)
        prefix = json.dumps(header, ensure_ascii=False, separators=(",", ":"))[:-1]
        file.write(f'{prefix},"features":[\n')
        for index, feature in enumerate(payload["features"]):
            if index:
                file.write(",\n")
            file.write(json.dumps(feature, ensure_ascii=False, separators=(",", ":")))
        file.write("\n]}\n")
    temporary.replace(output)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "source",
        type=Path,
        help="HIRA '전국 병의원 및 약국 현황' ZIP archive or 1.병원정보서비스 CSV",
    )
    parser.add_argument(
        "--facilities",
        type=Path,
        default=None,
        help="Optional 3.의료기관별상세정보서비스_01_시설정보 CSV when source is a CSV",
    )
    parser.add_argument(
        "--reference-date",
        default=None,
        help="Reference month/date (e.g. 2026-09); auto-detected from ZIP filename when omitted",
    )
    parser.add_argument("--encoding", default=None, help="CSV encoding override")
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()

    if args.source.suffix.lower() == ".zip":
        hospitals, facilities, detected_ref = read_rows_from_zip(args.source)
        reference_date = args.reference_date or detected_ref
    else:
        hospitals = list(
            csv.DictReader(io.StringIO(decode_text(args.source.read_bytes(), args.encoding)))
        )
        facilities = (
            list(
                csv.DictReader(
                    io.StringIO(decode_text(args.facilities.read_bytes(), args.encoding))
                )
            )
            if args.facilities
            else []
        )
        reference_date = args.reference_date

    if not reference_date:
        raise ValueError("Specify --reference-date (e.g. 2026-09)")

    payload, missing_coords, matched_fac = build(hospitals, facilities, reference_date)
    write_geojson(args.output, payload)

    tertiary = sum(1 for f in payload["features"] if f["properties"]["grade"] == "상급종합")
    general = len(payload["features"]) - tertiary
    print(
        f"Wrote {len(payload['features']):,} hospitals "
        f"(상급종합 {tertiary:,}, 종합병원 {general:,}) as of {reference_date} "
        f"(facilities matched: {matched_fac:,}, missing coords: {missing_coords:,})"
    )
    print(args.output)


if __name__ == "__main__":
    main()
