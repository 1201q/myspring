"""Build nationwide apartment complex GeoJSON overlays by joining:
1. Korea Real Estate Board (REB) apartment complex registry (data.go.kr 15106861, 2026-08-31)
2. V-World GIS integrated building SHPs (16 regions, 2026-12-09) via PNU (19-digit parcel ID)
3. Korea Elevator Safety Agency building coordinates (data.go.kr 15156424, 2025-12-12) as road-address fallback
"""

import csv
import json
import math
import re
import sys
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor, as_completed
from io import BytesIO
from pathlib import Path
from shutil import copyfileobj
from tempfile import TemporaryFile
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
DEPS = ROOT / "data/sgis-python-dependencies"
if DEPS.exists():
    sys.path.insert(0, str(DEPS))

import shapefile

REB_CSV = ROOT / "data/apartments/raw/reb-complex-basic-20260831.csv"
ELEV_CSV = ROOT / "data/apartments/raw/elevator-building-coords-20251212.csv"
VWORLD_DIR = ROOT / "data/apartments/raw/vworld"
OUTPUT_DIR = ROOT / "frontend/public/data/apartments"

# Pure-Python exact inverse Transverse Mercator for EPSG:5186 (GRS80 / Korea Central Belt 2010) -> WGS84
_GRS80_A = 6378137.0
_GRS80_F = 1.0 / 298.257222101
_GRS80_E2 = 2.0 * _GRS80_F - _GRS80_F * _GRS80_F
_GRS80_EP2 = _GRS80_E2 / (1.0 - _GRS80_E2)
_GRS80_E1 = (1.0 - math.sqrt(1.0 - _GRS80_E2)) / (1.0 + math.sqrt(1.0 - _GRS80_E2))
_TM_LON0 = math.radians(127.0)
_TM_LAT0 = math.radians(38.0)
_TM_X0 = 200000.0
_TM_Y0 = 600000.0


def _meridional_arc(lat_rad: float) -> float:
    e2 = _GRS80_E2
    e4 = e2 * e2
    e6 = e4 * e2
    return _GRS80_A * (
        (1.0 - e2 / 4.0 - 3.0 * e4 / 64.0 - 5.0 * e6 / 256.0) * lat_rad
        - (3.0 * e2 / 8.0 + 3.0 * e4 / 32.0 + 45.0 * e6 / 1024.0) * math.sin(2.0 * lat_rad)
        + (15.0 * e4 / 256.0 + 45.0 * e6 / 1024.0) * math.sin(4.0 * lat_rad)
        - (35.0 * e6 / 3072.0) * math.sin(6.0 * lat_rad)
    )


_TM_M0 = _meridional_arc(_TM_LAT0)


def epsg5186_to_wgs84(x: float, y: float) -> tuple[float, float]:
    e2 = _GRS80_E2
    e4 = e2 * e2
    e6 = e4 * e2
    m = _TM_M0 + (y - _TM_Y0)
    mu = m / (_GRS80_A * (1.0 - e2 / 4.0 - 3.0 * e4 / 64.0 - 5.0 * e6 / 256.0))
    e1 = _GRS80_E1
    phi1 = (
        mu
        + (3.0 * e1 / 2.0 - 27.0 * (e1**3) / 32.0) * math.sin(2.0 * mu)
        + (21.0 * (e1**2) / 16.0 - 55.0 * (e1**4) / 32.0) * math.sin(4.0 * mu)
        + (151.0 * (e1**3) / 96.0) * math.sin(6.0 * mu)
        + (1097.0 * (e1**4) / 512.0) * math.sin(8.0 * mu)
    )
    sin_p = math.sin(phi1)
    cos_p = math.cos(phi1)
    tan_p = math.tan(phi1)
    c1 = _GRS80_EP2 * cos_p * cos_p
    t1 = tan_p * tan_p
    n1 = _GRS80_A / math.sqrt(1.0 - e2 * sin_p * sin_p)
    r1 = _GRS80_A * (1.0 - e2) / ((1.0 - e2 * sin_p * sin_p) ** 1.5)
    d = (x - _TM_X0) / n1
    d2 = d * d
    d3 = d2 * d
    d4 = d2 * d2
    d5 = d4 * d
    d6 = d4 * d2
    lat = phi1 - (n1 * tan_p / r1) * (
        d2 / 2.0
        - (5.0 + 3.0 * t1 + 10.0 * c1 - 4.0 * c1 * c1 - 9.0 * _GRS80_EP2) * d4 / 24.0
        + (61.0 + 90.0 * t1 + 298.0 * c1 + 45.0 * t1 * t1 - 252.0 * _GRS80_EP2 - 3.0 * c1 * c1)
        * d6
        / 720.0
    )
    lon = _TM_LON0 + (
        d
        - (1.0 + 2.0 * t1 + c1) * d3 / 6.0
        + (5.0 - 2.0 * c1 + 28.0 * t1 - 3.0 * c1 * c1 + 8.0 * _GRS80_EP2 + 24.0 * t1 * t1)
        * d5
        / 120.0
    ) / cos_p
    return math.degrees(lon), math.degrees(lat)

SIDO_TO_REGION = {
    "11": "seoul",
    "12": "jeonnamgwangju",
    "29": "jeonnamgwangju",
    "46": "jeonnamgwangju",
    "26": "busan",
    "27": "daegu",
    "28": "incheon",
    "30": "daejeon",
    "31": "ulsan",
    "36": "sejong",
    "41": "gyeonggi",
    "43": "chungbuk",
    "44": "chungnam",
    "47": "gyeongbuk",
    "48": "gyeongnam",
    "50": "jeju",
    "42": "gangwon",
    "51": "gangwon",
    "45": "jeonbuk",
    "52": "jeonbuk",
}

REGION_TO_ZIP_CODE = {
    "seoul": "11",
    "jeonnamgwangju": "12",
    "busan": "26",
    "daegu": "27",
    "incheon": "28",
    "daejeon": "30",
    "ulsan": "31",
    "sejong": "36",
    "gyeonggi": "41",
    "chungbuk": "43",
    "chungnam": "44",
    "gyeongbuk": "47",
    "gyeongnam": "48",
    "jeju": "50",
    "gangwon": "51",
    "jeonbuk": "52",
}

SIDO_NAME_TO_REGION = {
    "서울특별시": "seoul",
    "서울": "seoul",
    "부산광역시": "busan",
    "부산": "busan",
    "대구광역시": "daegu",
    "대구": "daegu",
    "인천광역시": "incheon",
    "인천": "incheon",
    "광주광역시": "jeonnamgwangju",
    "광주": "jeonnamgwangju",
    "전라남도": "jeonnamgwangju",
    "전남": "jeonnamgwangju",
    "전남광주통합특별시": "jeonnamgwangju",
    "대전광역시": "daejeon",
    "대전": "daejeon",
    "울산광역시": "ulsan",
    "울산": "ulsan",
    "세종특별자치시": "sejong",
    "세종": "sejong",
    "경기도": "gyeonggi",
    "경기": "gyeonggi",
    "강원특별자치도": "gangwon",
    "강원도": "gangwon",
    "강원": "gangwon",
    "충청북도": "chungbuk",
    "충북": "chungbuk",
    "충청남도": "chungnam",
    "충남": "chungnam",
    "전북특별자치도": "jeonbuk",
    "전라북도": "jeonbuk",
    "전북": "jeonbuk",
    "경상북도": "gyeongbuk",
    "경북": "gyeongbuk",
    "경상남도": "gyeongnam",
    "경남": "gyeongnam",
    "제주특별자치도": "jeju",
    "제주": "jeju",
}

ROAD_RE = re.compile(r"([가-힣0-9A-Za-z·]+(?:대로|로|길))\s*(\d+(?:-\d+)?)")
SPACE_RE = re.compile(r"\s+")
DATE_RE = re.compile(r"^(\d{4})-?(\d{2})-?(\d{2})$")


SI_BEFORE_GU_RE = re.compile(r"([가-힣]+)시([가-힣]+구)")


def normalize_lot_key(region_id: str, address: str) -> str | None:
    cleaned = SPACE_RE.sub(" ", (address or "").strip())
    if not cleaned:
        return None
    parts = cleaned.split(" ")
    if len(parts) < 3:
        return None
    # Drop sido token, normalize "수원시 장안구" -> "수원장안구" to match REB format
    body = "".join(parts[1:])
    body = SI_BEFORE_GU_RE.sub(r"\1\2", body)
    return f"{region_id}|{body}"


def extract_road_key(full_addr: str) -> tuple[str | None, str | None]:
    if not full_addr:
        return None, None
    cleaned = re.sub(r"\([^)]*\)", " ", full_addr).strip()
    parts = cleaned.split()
    if len(parts) < 3:
        return None, None
    region = SIDO_NAME_TO_REGION.get(parts[0])
    if not region:
        return None, None
    m = ROAD_RE.search(cleaned)
    if not m:
        return None, None
    road_name, road_num = m.group(1), m.group(2)
    sigungu = "" if region == "sejong" else parts[1]
    return f"{region}|{sigungu}|{road_name}|{road_num}", f"{region}|{road_name}|{road_num}"


def pick_complex_name(row: dict[str, str]) -> str:
    for col in ("단지명_도로명주소", "단지명_건축물대장", "단지명_공시가격"):
        val = SPACE_RE.sub(" ", (row.get(col) or "").strip())
        if val:
            return val
    return ""


def parse_approved_date(raw: str) -> tuple[str | None, int | None]:
    val = (raw or "").strip()
    m = DATE_RE.match(val)
    if not m:
        return None, None
    y, mo, d = int(m.group(1)), int(m.group(2)), int(m.group(3))
    if y < 1950 or y > 2035 or mo < 1 or mo > 12 or d < 1 or d > 31:
        return None, None
    return f"{y:04d}-{mo:02d}-{d:02d}", y * 100 + mo


def load_reb_apartments():
    by_region: dict[str, list[dict]] = defaultdict(list)
    total_rows = 0
    with REB_CSV.open("r", encoding="cp949", newline="") as f:
        for row in csv.DictReader(f):
            total_rows += 1
            if (row.get("단지종류") or "").strip() != "1":
                continue
            pnu = (row.get("필지고유번호") or "").strip()
            if len(pnu) < 10:
                continue
            region_id = SIDO_TO_REGION.get(pnu[:2])
            if not region_id:
                continue
            units_s = (row.get("세대수") or "").strip()
            units = int(units_s) if units_s.isdigit() else 0
            if units <= 0:
                continue
            dongs_s = (row.get("동수") or "").strip()
            dongs = int(dongs_s) if dongs_s.isdigit() else 0
            name = pick_complex_name(row)
            if not name:
                continue
            dt, ym = parse_approved_date(row.get("사용승인일", ""))
            if not dt or not ym:
                continue
            lot_addr = SPACE_RE.sub(" ", (row.get("주소") or "").strip())
            road_part = SPACE_RE.sub(" ", (row.get("도로명주소") or "").strip())
            addr_parts = lot_addr.split(" ")
            if road_part and addr_parts:
                if region_id == "sejong":
                    full_road = f"{addr_parts[0]} {road_part}"
                elif len(addr_parts) >= 2:
                    full_road = f"{addr_parts[0]} {addr_parts[1]} {road_part}"
                else:
                    full_road = f"{addr_parts[0]} {road_part}"
            else:
                full_road = ""
            by_region[region_id].append(
                {
                    "id": (row.get("단지고유번호") or "").strip(),
                    "pnu": pnu,
                    "name": name,
                    "units": units,
                    "dongs": dongs,
                    "dt": dt,
                    "ym": ym,
                    "lot_addr": lot_addr,
                    "full_road": full_road,
                    "lot_key": normalize_lot_key(region_id, lot_addr),
                }
            )
    return by_region, total_rows


def load_elevator_index():
    exact: dict[str, list[tuple[float, float]]] = defaultdict(list)
    loose: dict[str, list[tuple[float, float]]] = defaultdict(list)
    with ELEV_CSV.open("r", encoding="utf-8-sig", newline="") as f:
        for row in csv.DictReader(f):
            try:
                lon = float((row.get("경도") or "").strip())
                lat = float((row.get("위도") or "").strip())
            except ValueError:
                continue
            if not (124.0 <= lon <= 132.0 and 33.0 <= lat <= 39.0):
                continue
            k_exact, k_loose = extract_road_key(row.get("건물주소", ""))
            if k_exact:
                exact[k_exact].append((lon, lat))
            if k_loose:
                loose[k_loose].append((lon, lat))
    # Collapse to mean coordinates; keep loose only if points are clustered within ~500m
    exact_mean = {
        k: (sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts))
        for k, pts in exact.items()
    }
    loose_mean = {}
    for k, pts in loose.items():
        lons = [p[0] for p in pts]
        lats = [p[1] for p in pts]
        if max(lons) - min(lons) <= 0.006 and max(lats) - min(lats) <= 0.005:
            loose_mean[k] = (sum(lons) / len(lons), sum(lats) / len(lats))
    return exact_mean, loose_mean


def scan_vworld_region(args):
    region_id, zip_path_str, target_pnus, target_pnu15, target_lot_keys = args
    zip_path = Path(zip_path_str)
    # Accumulate [sum_wx, sum_wy, sum_w, max_floors] for housing(02000) and any building
    pnu_housing: dict[str, list[float]] = {}
    pnu_any: dict[str, list[float]] = {}
    pnu15_housing: dict[str, list[float]] = {}
    lot_housing: dict[str, list[float]] = {}
    lot_any: dict[str, list[float]] = {}

    def add_acc(store: dict[str, list[float]], key: str, cx: float, cy: float, weight: float, floors: int):
        acc = store.get(key)
        if acc is None:
            store[key] = [cx * weight, cy * weight, weight, float(floors)]
        else:
            acc[0] += cx * weight
            acc[1] += cy * weight
            acc[2] += weight
            if floors > acc[3]:
                acc[3] = float(floors)

    with ZipFile(zip_path) as archive, TemporaryFile() as shp_f, TemporaryFile() as dbf_f:
        stem = next(n[:-4] for n in archive.namelist() if n.lower().endswith(".shp"))
        for suffix, target in (("shp", shp_f), ("dbf", dbf_f)):
            with archive.open(f"{stem}.{suffix}") as src:
                copyfileobj(src, target, length=1024 * 1024)
            target.seek(0)
        shx_bytes = BytesIO(archive.read(f"{stem}.shx"))
        with shapefile.Reader(shp=shp_f, shx=shx_bytes, dbf=dbf_f, encoding="cp949") as sf:
            for idx, rec in enumerate(sf.iterRecords(fields=["A2", "A4", "A5", "A8", "A26"])):
                pnu = (rec["A2"] or "").strip()
                pnu15 = pnu[:15] if len(pnu) >= 15 else ""
                is_housing = (rec["A8"] or "").strip() == "02000"
                matched_pnu = pnu if pnu in target_pnus else None
                matched_pnu15 = pnu15 if (matched_pnu is None and is_housing and pnu15 in target_pnu15) else None
                matched_lot = None
                if matched_pnu is None:
                    a4 = (rec["A4"] or "").strip()
                    a5 = (rec["A5"] or "").strip()
                    if a4 and a5:
                        lk = normalize_lot_key(region_id, f"{a4} {a5}")
                        if lk in target_lot_keys:
                            matched_lot = lk
                if matched_pnu is None and matched_pnu15 is None and matched_lot is None:
                    continue
                shp_obj = sf.shape(idx)
                bbox = getattr(shp_obj, "bbox", None)
                if not bbox or len(bbox) != 4:
                    continue
                cx = (bbox[0] + bbox[2]) * 0.5
                cy = (bbox[1] + bbox[3]) * 0.5
                area = max(1.0, (bbox[2] - bbox[0]) * (bbox[3] - bbox[1]))
                raw_fl = rec["A26"]
                floors = int(raw_fl) if isinstance(raw_fl, (int, float)) and raw_fl > 0 else 0
                if matched_pnu is not None:
                    add_acc(pnu_any, matched_pnu, cx, cy, area, floors)
                    if is_housing:
                        add_acc(pnu_housing, matched_pnu, cx, cy, area, floors)
                if matched_pnu15 is not None:
                    add_acc(pnu15_housing, matched_pnu15, cx, cy, area, floors)
                if matched_lot is not None:
                    add_acc(lot_any, matched_lot, cx, cy, area, floors)
                    if is_housing:
                        add_acc(lot_housing, matched_lot, cx, cy, area, floors)

    def finalize(store: dict[str, list[float]]):
        out = {}
        for k, (sx, sy, sw, fl) in store.items():
            lon, lat = epsg5186_to_wgs84(sx / sw, sy / sw)
            if 124.0 <= lon <= 132.0 and 33.0 <= lat <= 39.0:
                out[k] = (round(lon, 6), round(lat, 6), int(fl))
        return out

    return (
        region_id,
        finalize(pnu_housing),
        finalize(pnu_any),
        finalize(pnu15_housing),
        finalize(lot_housing),
        finalize(lot_any),
    )


def main():
    print("Loading REB apartment complex registry...")
    by_region, total_reb_rows = load_reb_apartments()
    total_apts = sum(len(v) for v in by_region.values())
    print(f"Loaded {total_apts:,} apartments (from {total_reb_rows:,} total housing rows) across {len(by_region)} regions.")

    print("Loading elevator building coordinates index...")
    elev_exact, elev_loose = load_elevator_index()
    print(f"Indexed {len(elev_exact):,} exact road keys and {len(elev_loose):,} unique region-road keys.")

    tasks = []
    for region_id, items in sorted(by_region.items()):
        code = REGION_TO_ZIP_CODE[region_id]
        zip_path = VWORLD_DIR / f"AL_D010_{code}_20261209.zip"
        if not zip_path.exists():
            raise FileNotFoundError(f"Missing V-World ZIP: {zip_path}")
        target_pnus = {it["pnu"] for it in items}
        target_pnu15 = {it["pnu"][:15] for it in items if len(it["pnu"]) >= 15}
        target_lots = {it["lot_key"] for it in items if it["lot_key"]}
        tasks.append((region_id, str(zip_path), target_pnus, target_pnu15, target_lots))

    print(f"Scanning {len(tasks)} V-World GIS building SHPs in parallel...")
    vworld_results = {}
    with ProcessPoolExecutor(max_workers=6) as pool:
        futures = {pool.submit(scan_vworld_region, t): t[0] for t in tasks}
        for fut in as_completed(futures):
            region_id, pnu_h, pnu_a, pnu15_h, lot_h, lot_a = fut.result()
            vworld_results[region_id] = (pnu_h, pnu_a, pnu15_h, lot_h, lot_a)
            print(
                f"  [V-World] {region_id:15s}: pnu_h={len(pnu_h):,}, pnu15_h={len(pnu15_h):,}, lot={len(lot_a):,}"
            )

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    overview_features = []
    region_stats = []
    totals = defaultdict(int)

    for region_id in sorted(by_region.keys()):
        items = by_region[region_id]
        pnu_h, pnu_a, pnu15_h, lot_h, lot_a = vworld_results[region_id]
        features = []
        r_vworld = 0
        r_elev = 0
        r_unmatched = 0

        for it in items:
            coord = None
            floors = 0

            hit = pnu_h.get(it["pnu"]) or pnu_a.get(it["pnu"])
            if not hit and it["lot_key"]:
                hit = lot_h.get(it["lot_key"]) or lot_a.get(it["lot_key"])
            if not hit and len(it["pnu"]) >= 15:
                hit = pnu15_h.get(it["pnu"][:15])
            if hit:
                coord = (hit[0], hit[1])
                floors = hit[2]
                source = "vworld"
                r_vworld += 1
            else:
                k_ex, k_lo = extract_road_key(it["full_road"])
                ehit = elev_exact.get(k_ex) if k_ex else None
                if not ehit and k_lo:
                    ehit = elev_loose.get(k_lo)
                if ehit:
                    coord = (round(ehit[0], 6), round(ehit[1], 6))
                    source = "elevator"
                    r_elev += 1
                else:
                    r_unmatched += 1
                    continue

            props = {
                "id": it["id"],
                "n": it["name"],
                "u": it["units"],
                "d": it["dongs"],
                "ym": it["ym"],
                "dt": it["dt"],
                "a": it["full_road"] or it["lot_addr"],
            }
            if floors > 0:
                props["f"] = floors

            feat = {
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [coord[0], coord[1]]},
                "properties": props,
            }
            features.append(feat)
            if it["units"] >= 500:
                overview_features.append(feat)

        out_path = OUTPUT_DIR / f"{region_id}.geojson"
        payload = {
            "type": "FeatureCollection",
            "features": features,
        }
        encoded = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        out_path.write_bytes(encoded)

        matched = r_vworld + r_elev
        rate = matched / len(items) * 100.0 if items else 0.0
        region_stats.append(
            {
                "regionId": region_id,
                "filename": f"{region_id}.geojson",
                "total": len(items),
                "matched": matched,
                "vworld": r_vworld,
                "elevator": r_elev,
                "unmatched": r_unmatched,
                "matchRate": round(rate, 2),
                "bytes": len(encoded),
            }
        )
        totals["total"] += len(items)
        totals["matched"] += matched
        totals["vworld"] += r_vworld
        totals["elevator"] += r_elev
        totals["unmatched"] += r_unmatched
        print(
            f"  [OUT] {region_id:15s}: {matched:,}/{len(items):,} ({rate:.1f}%) "
            f"[vworld={r_vworld:,}, elev={r_elev:,}, miss={r_unmatched:,}] -> {len(encoded)/1024:.0f} KB"
        )

    overview_path = OUTPUT_DIR / "overview.geojson"
    overview_bytes = json.dumps(
        {"type": "FeatureCollection", "features": overview_features},
        ensure_ascii=False,
        separators=(",", ":"),
    ).encode("utf-8")
    overview_path.write_bytes(overview_bytes)

    overall_rate = totals["matched"] / max(1, totals["total"]) * 100.0
    source_meta = {
        "referenceDate": "2026-12-09",
        "rebReferenceDate": "2026-08-31",
        "elevatorReferenceDate": "2025-12-12",
        "sources": [
            {
                "name": "한국부동산원 공동주택 단지 식별정보 기본정보",
                "url": "https://www.data.go.kr/data/15106861/fileData.do",
                "date": "2026-08-31",
            },
            {
                "name": "국토교통부 브이월드 GIS건물통합정보",
                "url": "https://www.vworld.kr/dtmk/dtmk_ntads_s002.do?dsId=18",
                "date": "2026-12-09",
            },
            {
                "name": "한국승강기안전공단 승강기 설치 건물 좌표 목록",
                "url": "https://www.data.go.kr/data/15156424/fileData.do",
                "date": "2025-12-12",
            },
        ],
        "overviewMinUnits": 500,
        "overviewCount": len(overview_features),
        "overviewBytes": len(overview_bytes),
        "totals": {**totals, "matchRate": round(overall_rate, 2)},
        "regions": region_stats,
    }
    (OUTPUT_DIR / "source.json").write_text(
        json.dumps(source_meta, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    print(
        f"\nDONE! Overall: {totals['matched']:,}/{totals['total']:,} ({overall_rate:.2f}%) "
        f"| vworld={totals['vworld']:,}, elevator={totals['elevator']:,}, unmatched={totals['unmatched']:,}"
    )
    print(f"Overview (>=500 units): {len(overview_features):,} complexes ({len(overview_bytes)/1024:.0f} KB)")


if __name__ == "__main__":
    main()
