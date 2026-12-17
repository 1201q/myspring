"""Build the national traditional market GeoJSON snapshot from data.go.kr standard data."""

import argparse
from collections import defaultdict
import csv
from datetime import date
import hashlib
import io
import json
from pathlib import Path
import re
from tempfile import NamedTemporaryFile


OUTPUT = Path(__file__).resolve().parents[1] / "frontend/public/data/traditional-markets.geojson"

FIELD_ALIASES = {
    "name": ("시장명", "MRKT_NM"),
    "market_type": ("시장유형", "MRKT_TYPE"),
    "road_address": ("소재지도로명주소", "RDNMADR"),
    "lot_address": ("소재지지번주소", "LNMADR"),
    "cycle": ("시장개설주기", "MRKT_ESTBL_CYCLE"),
    "latitude": ("위도", "LATITUDE"),
    "longitude": ("경도", "LONGITUDE"),
    "stores": ("점포수", "STOR_NUMBER"),
    "items": ("취급품목", "TRTMNT_PRDLST"),
    "vouchers": ("사용가능상품권", "USE_GCCT"),
    "toilet": ("공중화장실보유여부", "PBLIC_TOILET_YN"),
    "parking": ("주차장보유여부", "PRKPLCE_YN"),
    "opened_year": ("개설연도", "ESTBL_YEAR"),
    "reference_date": ("데이터기준일자", "REFERENCE_DATE"),
}


def pick_field(row: dict, key: str) -> str:
    for name in FIELD_ALIASES[key]:
        if name in row and row[name] is not None:
            return str(row[name]).strip()
    return ""


def iter_rows(path: Path, encoding: str | None = None):
    if path.suffix.lower() == ".json":
        payload = json.loads(path.read_text(encoding="utf-8"))
        rows = (
            payload
            if isinstance(payload, list)
            else payload.get("rows") or payload.get("records") or []
        )
        for idx, row in enumerate(rows, start=1):
            yield f"{path.name}#{idx}", row
        return

    raw = path.read_bytes()
    if encoding:
        text = raw.decode(encoding)
    else:
        text = None
        for candidate in ("utf-8-sig", "cp949", "euc-kr"):
            try:
                decoded = raw.decode(candidate)
                if "시장명" in decoded[:400]:
                    text = decoded
                    break
            except UnicodeDecodeError:
                continue
        if text is None:
            text = raw.decode("utf-8-sig")
    for line, row in enumerate(csv.DictReader(io.StringIO(text)), start=2):
        yield f"{path.name}:{line}", row


def norm_key_text(text: str) -> str:
    return re.sub(r"\s+", "", (text or "").strip()).lower()


def load_semas_facilities(path: Path | None):
    if path is None:
        return {}
    raw = path.read_bytes()
    text = None
    for candidate in ("utf-8-sig", "cp949", "euc-kr"):
        try:
            decoded = raw.decode(candidate)
            if "시장명" in decoded[:400]:
                text = decoded
                break
        except UnicodeDecodeError:
            continue
    if text is None:
        text = raw.decode("utf-8-sig")

    by_name = defaultdict(list)
    for row in csv.DictReader(io.StringIO(text)):
        name = (row.get("시장명") or "").strip()
        if not name:
            continue
        by_name[norm_key_text(name)].append(row)
    return by_name


def match_facility(name: str, road: str, lot: str, by_name: dict):
    candidates = by_name.get(norm_key_text(name), [])
    if not candidates:
        return None
    if len(candidates) == 1:
        return candidates[0]
    address = norm_key_text(f"{road} {lot}")
    for candidate in candidates:
        sgg = norm_key_text(candidate.get("시군구") or "")
        c_road = norm_key_text(candidate.get("도로명주소") or "")
        if c_road and c_road in address:
            return candidate
        if sgg and sgg in address:
            return candidate
    return None


def classify_market_category(market_type: str) -> str:
    if "+" in market_type:
        return "상설·정기 병행"
    if market_type == "상설장":
        return "상설장"
    return "정기장"


def parse_positive_int(value: str) -> int | None:
    text = value.replace(",", "").strip()
    if not text:
        return None
    try:
        number = int(round(float(text)))
    except ValueError:
        return None
    return number if number > 0 else None


def normalize_list_text(value: str) -> str:
    parts = [part.strip() for part in re.split(r"[+,/]+", value) if part.strip()]
    seen = []
    for part in parts:
        if part not in seen:
            seen.append(part)
    return ", ".join(seen)


def stable_id(name: str, address: str) -> str:
    key = f"{name}|{address}"
    return "m-" + hashlib.sha256(key.encode("utf-8")).hexdigest()[:12]


def build(source: Path, encoding: str | None, facilities_path: Path | None):
    semas_by_name = load_semas_facilities(facilities_path)
    features = {}
    reference_dates = set()
    missing_coordinates = 0
    matched_facilities = 0

    for label, row in iter_rows(source, encoding):
        name = pick_field(row, "name")
        if not name:
            raise ValueError(f"Missing market name at {label}")

        ref_raw = pick_field(row, "reference_date")
        if ref_raw:
            reference_dates.add(date.fromisoformat(ref_raw))

        try:
            latitude = round(float(pick_field(row, "latitude")), 6)
            longitude = round(float(pick_field(row, "longitude")), 6)
        except ValueError:
            missing_coordinates += 1
            continue
        if not (124.0 <= longitude <= 132.0 and 33.0 <= latitude <= 39.5):
            missing_coordinates += 1
            continue

        road = pick_field(row, "road_address")
        lot = pick_field(row, "lot_address")
        address = road or lot
        market_type = pick_field(row, "market_type") or "상설장"
        category = classify_market_category(market_type)

        feature_id = stable_id(name, address)
        if feature_id in features:
            raise ValueError(f"Duplicate market {name} ({address}) at {label}")

        props: dict = {"name": name, "type": market_type, "category": category}
        cycle = pick_field(row, "cycle")
        if cycle:
            props["cycle"] = cycle.replace("+", ", ")
        if address:
            props["address"] = address

        stores = parse_positive_int(pick_field(row, "stores"))
        if stores is not None:
            props["stores"] = stores

        items = normalize_list_text(pick_field(row, "items"))
        if items:
            props["items"] = items

        vouchers = normalize_list_text(pick_field(row, "vouchers"))
        if vouchers:
            props["vouchers"] = vouchers

        parking = pick_field(row, "parking").upper()
        if parking in {"Y", "N"}:
            props["parking"] = parking == "Y"

        toilet = pick_field(row, "toilet").upper()
        if toilet in {"Y", "N"}:
            props["toilet"] = toilet == "Y"

        opened_year = parse_positive_int(pick_field(row, "opened_year"))
        if opened_year is not None and 1800 <= opened_year <= 2100:
            props["openedYear"] = opened_year

        if semas_by_name:
            fac = match_facility(name, road, lot, semas_by_name)
            if fac is not None:
                matched_facilities += 1
                if (fac.get("아케이드 보유 여부") or "").strip().upper() == "Y":
                    props["arcade"] = True
                if (fac.get("시장전용 고객주차장_보유여부") or "").strip().upper() == "Y":
                    props["dedicatedParking"] = True

        features[feature_id] = {
            "type": "Feature",
            "id": feature_id,
            "geometry": {"type": "Point", "coordinates": [longitude, latitude]},
            "properties": props,
        }

    if not features or not reference_dates:
        raise ValueError("Expected traditional markets with valid coordinates and reference dates")

    ordered = sorted(
        features.values(),
        key=lambda f: (f["properties"]["name"], f["id"]),
    )
    payload: dict = {
        "type": "FeatureCollection",
        "referenceDate": max(reference_dates).isoformat(),
        "totalCount": len(ordered) + missing_coordinates,
        "excludedWithoutCoordinates": missing_coordinates,
        "features": ordered,
    }
    return payload, missing_coordinates, matched_facilities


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
        help="Downloaded data.go.kr 15012894 standard JSON or CSV file",
    )
    parser.add_argument(
        "--facilities",
        type=Path,
        default=None,
        help="Optional SEMAS 15052837 facilities CSV for arcade/dedicated parking enrichment",
    )
    parser.add_argument("--encoding", default=None, help="CSV encoding override")
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()

    payload, missing_coords, matched_fac = build(args.source, args.encoding, args.facilities)
    write_geojson(args.output, payload)

    print(
        f"Wrote {len(payload['features']):,} traditional markets as of {payload['referenceDate']} "
        f"(total: {payload['totalCount']:,}, missing coords: {missing_coords:,}, "
        f"facilities matched: {matched_fac:,})"
    )
    print(args.output)


if __name__ == "__main__":
    main()
