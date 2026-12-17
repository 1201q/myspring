"""Build the 수도권 map feed from saved official ridership tables.

The optional development feed also uses the separately licensed Korail workbooks.
"""

import argparse
import calendar
import csv
import html
import json
import math
import re
from collections import Counter, defaultdict
from datetime import date
from decimal import Decimal, ROUND_HALF_UP
from io import BytesIO, StringIO
from pathlib import Path
from zipfile import ZipFile


ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data/metro-ridership-audit"
PUBLIC = ROOT / "frontend/public/data/subway"
LAST = "2026-10"
SEOUL_CARD = "https://data.seoul.go.kr/dataList/OA-12914/F/1/datasetView.do"
SEOUL_LEGACY = "https://www.data.go.kr/data/15138598/fileData.do"
INCHEON = "https://www.ictr.or.kr/main/bbs/bbsMsgDetail.do?bcd=opendata&msg_seq="
KRIC = "https://www.kric.go.kr/jsp/industry/rss/citystapassList.jsp?q_org_cd=A010010"
KORAIL = "https://info.korail.com/info/selectBbsNttList.do?bbsNo=425&key=867"
CARD_LINES = {
    **{f"{n}호선": n for n in range(1, 10)},
    **dict.fromkeys(("경부선", "경인선", "경원선", "장항선"), 1),
    "일산선": 3, "과천선": 4, "안산선": 4,
    **dict.fromkeys(("9호선2단계", "9호선2~3단계"), 9),
    "경의선": 12, "중앙선": 12, "경춘선": 13, "수인선": 14, "분당선": 14,
    "공항철도 1호선": 16, "경강선": 17, "서해선": 18, "우이신설선": 19, "신림선": 20,
}
OPERATORS = {
    11: ("서울교통공사", {}),
    27: ("인천교통공사", {"1호선": 10, "2호선": 11, "7호선": 7}),
    29: ("공항철도", {"공항철도": 16}),
    30: ("서울시메트로9호선", {"9호선": 9}),
    42: ("용인경전철", {"용인경전철": 22}),
    43: ("의정부경전철", {"의정부경전철": 21}),
    45: ("신분당선 강남–정자", {"신분당선": 15}),
    46: ("신분당선 정자–광교", {"신분당선": 15}),
    47: ("김포골드라인", {"김포골드": 23}),
    48: ("남서울경전철", {"신림선": 20}),
    50: ("우이신설도시철도", {"우이신설선": 19}),
    53: ("신분당선 신사–강남", {"신분당선": 15}),
    54: ("남양주도시공사", {"4호선": 4, "8호선": 8}),
    55: ("구리도시공사", {"8호선": 8}),
}
ALIASES = {
    "동대문운동장": "동대문역사문화공원",
    "당고개": "불암산", "성내": "잠실나루", "뚝섬유원지": "자양", "한양대앞": "한양대",
    "구로공단": "구로디지털단지", "가리봉": "가산디지털단지", "석수역": "석수",
    "성북": "광운대", "청량리지하": "청량리", "신이매": "이매", "주안국가산업단지": "주안국가산단",
    "디엠시": "디지털미디어시티", "dmc": "디지털미디어시티", "수색역": "수색",
    "평택지제": "평택지제", "지제": "평택지제", "기흥구갈": "기흥",
    "쌍용나사렛대": "쌍용", "원곡": "시우", "대곡역": "대곡",
    "유원지": "자양", "용인대": "시청용인대", "시청용인대입구": "시청용인대",
    "운동장송담대": "용인중앙시장", "운동장": "용인중앙시장", "서구청": "서해구청",
    "부평삼거리부평삼거리": "부평삼거리", "쌍용동": "쌍용",
    "경기도청북부청사": "경기도청북부청사", "세말": "새말",
    "탑석역": "탑석", "공항1터미널": "인천공항1터미널", "공항2터미널": "인천공항2터미널",
    "인천국제공항": "인천공항1터미널", "인천공항": "인천공항1터미널",
}
LINE_ALIASES = {
    (1, "시흥"): "금천구청",
    (1, "의정부북부"): "가능", (1, "주내"): "양주",
    (4, "이수"): "총신대입구", (4, "미아삼거리"): "미아사거리",
    (4, "공단"): "초지",
    (7, "총신대입구"): "이수", (12, "화전"): "한국항공대",
    (12, "효창공원"): "효창공원앞", (12, "서강"): "서강대", (6, "효창공원"): "효창공원앞",
    (13, "신남"): "김유정", (14, "경원대"): "가천대",
    (15, "양재시민의숲매헌"): "양재시민의숲",
    (17, "신이매"): "이매", (18, "원곡"): "시우",
}
OPENED = {
    (6, "상월곡"): (2000, 8, 7), (6, "돌곶이"): (2000, 8, 7),
    (6, "석계"): (2000, 8, 7), (6, "태릉입구"): (2000, 8, 7),
    (6, "화랑대"): (2000, 8, 7), (6, "봉화산"): (2000, 8, 7),
    **{(11, None): (2016, 7, 30), (19, None): (2017, 9, 2),
       (20, None): (2022, 5, 28), (23, None): (2019, 9, 28)},
    **{(4, name): (2022, 3, 19) for name in ("진접", "오남", "별내별가람")},
    **{(8, name): (2024, 8, 10) for name in ("암사역사공원", "별내", "다산", "동구릉", "구리", "장자호수공원")},
    **{(7, name): (2021, 5, 22) for name in ("산곡", "석남")},
    **{(10, name): (2025, 6, 28) for name in ("검단호수공원", "신검단중앙", "아라")},
}
INCHEON_WEST_7 = {"까치울", "부천종합운동장", "춘의", "신중동", "부천시청", "상동",
                  "삼산체육관", "굴포천", "부평구청", "산곡", "석남"}
CENTRAL_WEST = {"이촌", "서빙고", "한남", "옥수", "응봉", "왕십리", "청량리"}
SHARED_GATES = {
    (1, "금정"): (4,), (1, "용산"): (12,), (1, "광운대"): (13,),
    (12, "회기"): (1, 13), (12, "왕십리"): (14,), (12, "청량리"): (13, 14),
    (12, "상봉"): (13,), (12, "망우"): (13,), (12, "중랑"): (13,),
    (3, "대곡"): (12,), (5, "까치산"): (2,),
    **{(4, name): (14,) for name in ("한대앞", "중앙", "고잔", "초지", "안산", "신길온천", "정왕", "오이도")},
}


def read_text(raw):
    try:
        return raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        return raw.decode("cp949")


def station_name(line, name):
    name = re.sub(r"\([^)]*\)", "", name.strip())
    name = re.sub(r"[\W_]+", "", name).lower().removesuffix("역")
    if name == "신천":
        return "잠실새내" if line == 2 else name
    return LINE_ALIASES.get((line, name), ALIASES.get(name, name))


def korail_line(group, name):
    if group == "경원선" and station_name(1, name) in CENTRAL_WEST:
        return 12
    return CARD_LINES[group]


def count(value):
    if value is None or str(value).strip() in {"", "-", "–"}:
        return 0
    return int(str(value).replace(",", "").strip().removesuffix(".0"))


def month_key(year, month):
    return f"{year}-{month:02d}"


def operating_days(line, name, year, month):
    opening = OPENED.get((line, name), OPENED.get((line, None)))
    days = calendar.monthrange(year, month)[1]
    if opening and opening[:2] == (year, month):
        return days - opening[2] + 1
    return days


def table_rows(body):
    for row in re.findall(r"<tr\b[^>]*>(.*?)</tr>", body, re.S | re.I):
        yield [html.unescape(re.sub(r"<[^>]*>", "", cell)).strip()
               for cell in re.findall(r"<td\b[^>]*>(.*?)</td>", row, re.S | re.I)]


def workbook_sheets(raw, *, boarding_only=False):
    if raw.startswith(b"PK"):
        from openpyxl import load_workbook
        with BytesIO(raw) as stream:
            workbook = load_workbook(stream, read_only=True, data_only=True)
            try:
                sheets = workbook.worksheets
                if boarding_only:
                    sheets = [next((sheet for sheet in sheets if sheet.title.strip().startswith("승하차")), sheets[0])]
                for sheet in sheets:
                    yield sheet.title, list(sheet.values)
            finally:
                workbook.close()
    else:
        import xlrd
        workbook = xlrd.open_workbook(file_contents=raw)
        sheets = workbook.sheets()
        if boarding_only:
            sheets = [next((sheet for sheet in sheets if sheet.name.strip().startswith("승하차")), sheets[0])]
        for sheet in sheets:
            yield sheet.name, [sheet.row_values(index) for index in range(sheet.nrows)]


class MetropolitanFeed:
    def __init__(self):
        features = json.loads((PUBLIC / "seoul-metropolitan-stations.geojson").read_bytes())["features"]
        self.features = defaultdict(list)
        for feature in features:
            props = feature["properties"]
            line = int(props["routeId"].split("-")[-1])
            self.features[line, station_name(line, props["name"])].append(feature)
        # Station coordinate from the National Railroad Authority's AREX file (15041331).
        self.features.setdefault((16, "디지털미디어시티"), [{
            "properties": {"routeId": "metro-16", "name": "디지털미디어시티", "lineName": "공항철도"},
            "geometry": {"coordinates": [126.898025, 37.577355]},
        }])
        self.sources = {}
        self.values = defaultdict(dict)
        self.unmapped = defaultdict(Counter)

    def source(self, key, provider, url):
        self.sources[key] = {"provider": provider, "source": url}
        return key

    def add(self, line, name, year, month, on, off, source, days=None, *, replace=False, variant=""):
        key = month_key(year, month)
        if key > LAST or min(on, off) < 0 or not (on or off):
            return
        clean = station_name(line, name)
        if (line, clean) not in self.features:
            self.unmapped[source][(line, name)] += 1
            return
        if (line, clean) == (1, "서울"):
            variant = variant or "seoul-metro"
        record = self.values[line, clean, variant]
        if replace or key not in record:
            record[key] = (on, off, days or operating_days(line, clean, year, month), source)

    def seoul_card(self):
        source = self.source("seoul-card", "서울 열린데이터광장 · 교통카드", SEOUL_CARD)
        coverage = defaultdict(set)
        totals = defaultdict(lambda: [0, 0, 0])
        for path in sorted(RAW.glob("CARD_SUBWAY_MONTH_*.csv")):
            seen = set()
            for row in csv.reader(StringIO(read_text(path.read_bytes()))):
                if len(row) < 5 or not re.fullmatch(r"\d{8}", row[0]):
                    continue
                day = date.fromisoformat(row[0])
                date_key = (day.year, day.month)
                coverage[date_key].add(day.day)
                route = CARD_LINES.get(row[1].strip())
                if route:
                    if row[1] == "경원선":
                        route = korail_line(row[1], row[2])
                    name = station_name(route, row[2])
                    variant = "korail" if route == 1 and name == "서울" and row[1] != "1호선" else ""
                    # Older exports can contain multiple records for the same station and day.
                    original = tuple(row[:5])
                    if original in seen:
                        raise ValueError(f"Duplicate Seoul card row: {original}")
                    seen.add(original)
                    entry = totals[*date_key, route, name, variant]
                    entry[0] += count(row[3])
                    entry[1] += count(row[4])
                    entry[2] |= 1 << (day.day - 1)
        for (year, month, route, name, variant), (on, off, observed_days) in totals.items():
            days = calendar.monthrange(year, month)[1]
            if len(coverage[year, month]) != days:
                continue
            observed_count = observed_days.bit_count()
            if observed_days == ((1 << observed_count) - 1) << (days - observed_count):
                days = observed_count
            self.add(route, name, year, month, on, off, source, days, variant=variant)
        expected = [(year, month) for year in range(2015, 2027)
                    for month in range(1, (11 if year == 2026 else 13))]
        missing = [month_key(*key) for key in expected
                   if len(coverage[key]) != calendar.monthrange(*key)[1]]
        if missing:
            raise ValueError(f"Incomplete Seoul card months: {', '.join(missing)}")

    def seoul_legacy(self):
        source = self.source("seoul-metro", "서울교통공사 · 역별 월별 승하차", SEOUL_LEGACY)
        with ZipFile(RAW / "seoul-legacy.zip") as archive:
            for path in sorted(archive.namelist()):
                if not (match := re.search(r"(\d{4})\.csv$", path)):
                    continue
                year = int(match[1])
                pairs = defaultdict(dict)
                for row in csv.reader(StringIO(read_text(archive.read(path)))):
                    if len(row) < 16 or not row[0].strip().isdigit() or row[2].strip() not in {"승차", "하차"}:
                        continue
                    code = int(row[0])
                    line = code // 100 % 10
                    if (100 <= code < 500 or 2500 <= code < 2900) and 1 <= line <= 8:
                        values = row[4:16]
                        if year == 2007:
                            # The official 2007 Q4 export contains fractional estimates.
                            values = [Decimal(value.replace(",", "")).quantize(
                                Decimal("1"), rounding=ROUND_HALF_UP
                            ) if "." in value else value for value in values]
                        pairs[line, row[1]][row[2].strip()] = list(map(count, values))
                for (line, name), pair in pairs.items():
                    for month, (on, off) in enumerate(zip(pair.get("승차", []), pair.get("하차", [])), 1):
                        self.add(line, name, year, month, on, off, source)

    def incheon(self):
        source = self.source("incheon-2003", "인천교통공사 · 2003년 승하차", f"{INCHEON}1")
        parts = dict(workbook_sheets((RAW / "inc-data-8-0.xls").read_bytes()))
        yearly = {}
        for kind in ("승차", "하차"):
            yearly[kind] = {row[1]: row[4:16] for row in parts[kind][5:]
                            if isinstance(row[1], str) and (10, station_name(10, row[1])) in self.features}
        for name in yearly["승차"].keys() & yearly["하차"].keys():
            for month, (on, off) in enumerate(zip(yearly["승차"][name], yearly["하차"][name]), 1):
                self.add(10, name, 2003, month, count(on), count(off), source)

        reports = {2005: (3, "inc-opendata-3-0.xls"), 2006: (15, "inc-2006-0.xls"),
                   2016: (149, "inc-extra-2016-149-0.bin"), 2026: (4103, "inc-4103.xlsx")}
        for path in RAW.glob("inc-year-*-*.bin"):
            _, _, year, post = path.stem.split("-")
            reports[int(year)] = (int(post), path.name)
        for year, (post, file) in sorted(reports.items()):
            url = f"{INCHEON}{post}"
            if year == 2016:
                url = url.replace("bcd=opendata", "bcd=data")
            source = self.source(f"incheon-{year}", f"인천교통공사 · {year}년 수송실적", url)
            for title, rows in workbook_sheets((RAW / file).read_bytes()):
                if year >= 2016 and "승하차" not in title.replace(" ", ""):
                    continue
                if (match := re.search(r"[127]호선", title.replace(" ", ""))):
                    line = {"1호선": 10, "2호선": 11, "7호선": 7}[match[0]]
                elif year < 2016:
                    line = 10
                else:
                    continue
                header = next(((index, row) for index, row in enumerate(rows[:8])
                               if str(row[0]).strip() == "역명" and any(x == "1월" or x == "7월" for x in row)), None)
                if not header:
                    continue
                index, months = header
                columns = []
                for column, value in enumerate(months):
                    if not (match := re.fullmatch(r"(\d{1,2})월", str(value).strip())):
                        continue
                    offset = 3 if year <= 2006 else 2
                    columns.append((int(match[1]), column + offset,
                                    column + offset + (3 if year <= 2006 else 1)))
                labels = rows[index] if year <= 2006 else rows[index + 1]
                if year > 2006 and any(str(labels[on]).strip() != "승차인원" or str(labels[off]).strip() != "하차인원"
                                       for _, on, off in columns):
                    continue
                if year <= 2006 and "역별" not in title:
                    continue
                for row in rows[index + (2 if year <= 2006 else 3):]:
                    name = str(row[0]).strip()
                    if (line, station_name(line, name)) not in self.features:
                        continue
                    for month, on, off in columns:
                        self.add(line, name, year, month, count(row[on]), count(row[off]),
                                 source, replace=(year >= 2016))

        source = self.source("incheon-2017", "인천교통공사 · 2017년 승하차", f"{INCHEON}1047")
        line = 10
        for row in csv.reader(StringIO(read_text((RAW / "inc-1047.csv").read_bytes()))):
            if len(row) < 5 or not row[1].strip().isdigit():
                continue
            # There is an 인천시청 row on each line. The 2호선 block starts at 검단오류.
            name = row[0].strip()
            if name == "계양":
                line = 10
            if name == "검단오류":
                line = 11
            self.add(line, name, 2017, count(row[1]), count(row[3]), count(row[4]), source, replace=True)

    def kric_tables(self):
        groups = defaultdict(dict)
        for path in RAW.glob("city-*-*-*.html"):
            _, org, year, page = path.stem.split("-")
            groups[int(org), int(year)][int(page)] = path
        for (org, year), pages in sorted(groups.items()):
            if org not in OPERATORS or 1 not in pages:
                continue
            title, routes = OPERATORS[org]
            first_page = read_text(pages[1].read_bytes())
            size = re.search(r"총\s*(\d+)건[^\n]*?/\s*(\d+)\s*페이지", first_page)
            if not size or not int(size[1]) or len(pages) < int(size[2]):
                continue
            # The airport operator's recent publication may contain boarding alone.
            source = self.source(f"kric-{org}",
                                 f"철도산업정보센터 · {title}", f"{KRIC}{org:03d}")
            for page in range(1, int(size[2]) + 1):
                for row in table_rows(read_text(pages[page].read_bytes())):
                    if len(row) != 28 or not (line := routes.get(row[1], CARD_LINES.get(row[1]) if org == 11 else None)):
                        continue
                    for month in range(1, 13):
                        on, off = map(count, row[2 + 2 * month:4 + 2 * month])
                        if not (on and off):
                            continue
                        if (org, year, month) == (43, 2019, 10) and (on, off) == tuple(map(count, row[20:22])):
                            continue
                        # Incheon and the new municipalities report distinct operator gate counts.
                        replace = org in {27, 54, 55}
                        if org == 27 and line == 7:
                            name = station_name(line, row[0])
                            if name not in INCHEON_WEST_7 or (
                                (year, month) < (2021, 12) and name not in {"산곡", "석남"}
                            ):
                                continue
                        self.add(line, row[0], year, month, on, off, source, replace=replace)

    def korail(self):
        source = self.source("korail", "한국철도공사 · 광역철도 역별 승하차", KORAIL)
        older = self.source("korail-archive", "한국철도공사 · 과거 역별 승하차",
                            f"{KORAIL}&pageIndex=2")
        with ZipFile(RAW / "korail-14415-0.bin") as archive:
            for name in archive.namelist():
                self.korail_year(int(name[:4]), archive.read(name), older)
        for year in range(2010, 2017):
            post = 14409 + year - 2010 if year < 2016 else 14416
            self.korail_year(year, (RAW / f"korail-{post}-0.bin").read_bytes(), older)
        for year in range(2017, 2027):
            path = ROOT / "data" / f"donghae-ridership-reference-{year}.xlsx"
            self.korail_year(year, path.read_bytes(), source)

    def korail_year(self, year, content, source):
        _, rows = next(workbook_sheets(content, boarding_only=True))
        # The earlier files put the route name on the total at the end of the block.
        header = next(((index, row.index("역명"), row.index("구분")) for index, row in enumerate(rows[:20])
                       if "역명" in row and "구분" in row), None)
        if year >= 2024:
            start, station_column, direction = 0, 1, 2
        elif header:
            start, station_column, direction = header
        else:
            first = next((row for row in rows if "승차" in row[:5] and any(
                isinstance(value, (int, float)) and value > 999 for value in row[3:10])), None)
            if not first:
                raise ValueError(f"No Korail boarding rows for {year}")
            start, direction = rows.index(first), first.index("승차")
            station_column = direction - 1
        pairs = defaultdict(dict)
        block = []
        korail_lines = {key: CARD_LINES[key] for key in (
            "경부선", "경인선", "경원선", "장항선", "일산선", "과천선", "안산선",
            "경의선", "중앙선", "경춘선", "수인선", "분당선", "경강선", "서해선",
        )}
        for row in rows[start:]:
            if len(row) < direction + 13 or row[direction] not in {"승차", "하차"}:
                continue
            name = str(row[station_column] or "").strip()
            values = row[direction + 1:direction + 13]
            if year >= 2024:
                if name and row[0] in korail_lines:
                    pairs[row[0], name][row[direction]] = list(map(count, values))
                continue
            compact = re.sub(r"\s+", "", name)
            if compact.endswith("합계"):
                group = compact.removesuffix("합계")
                for station, kind, data in block:
                    if group in korail_lines:
                        pairs[group, station][kind] = list(map(count, data))
                block.clear()
            elif name:
                block.append((name, row[direction], values))
        if not pairs:
            raise ValueError(f"No Korail station pairs for {year}")
        for (group, name), pair in pairs.items():
            line = korail_line(group, name)
            variant = "korail" if line == 1 and station_name(line, name) == "서울" else ""
            for month, (on, off) in enumerate(zip(pair.get("승차", []), pair.get("하차", [])), 1):
                # Older operator records fill gaps without replacing public card records.
                if on or off:
                    days = self.korail_opening_days(group, year, month)
                    self.add(line, name, year, month, on, off, source, days, variant=variant)

    @staticmethod
    def korail_opening_days(group, year, month):
        openings = {
            "중앙선": (2005, 12, 16), "경의선": (2009, 7, 1),
            "경춘선": (2010, 12, 21), "수인선": (2012, 6, 30),
        }
        opening = openings.get(group)
        if opening and opening[:2] == (year, month):
            return calendar.monthrange(year, month)[1] - opening[2] + 1
        return None

    def serialize(self):
        stations = []
        names = {key[:2] for key in self.values}
        line_names = {line["id"]: line["name"] for line in
                      json.loads((PUBLIC / "manifest.json").read_bytes())["lines"]}
        for (line, name, variant), records in sorted(self.values.items()):
            candidates = self.features[line, name]
            if (line, name) == (1, "서울"):
                feature = min(candidates, key=lambda f: f["geometry"]["coordinates"][1]) if variant == "korail" \
                    else max(candidates, key=lambda f: f["geometry"]["coordinates"][1])
            else:
                feature = max(candidates, key=lambda f: f["geometry"]["coordinates"][1])
            props = feature["properties"]
            routes = [props["routeId"]]
            # These shared sections publish gate counts only on the listed primary line.
            routes.extend(f"metro-{shared}" for shared in SHARED_GATES.get((line, name), ())
                          if (shared, name) not in names)
            label = f"{props['name']} · {props['lineName']}"
            if (line, name) == (1, "서울") and (1, "서울", "korail") in self.values:
                label += " 코레일" if variant == "korail" else " 서울교통공사"
            if len(routes) > 1:
                label += "".join(f"·{line_names[route]}" for route in routes[1:]) + " 공용 개찰구"
            spans = {}
            month_values = {}
            provider = ""
            for key, (*counts, source) in sorted(records.items()):
                if source != provider:
                    spans[key] = provider = source
                month_values[key] = counts
            stations.append({"id": f"metro-{line}:{name}:{variant}", "label": label,
                             "coordinates": feature["geometry"]["coordinates"], "routes": routes,
                             "shift": 0, "months": month_values, "sourceChanges": spans})
        assign_offsets(stations)
        months = sorted({month for station in stations for month in station["months"]})
        return {"provider": "수도권 역별 승하차", "source": SEOUL_CARD,
                "sources": self.sources, "months": months, "stations": stations}


def assign_offsets(stations):
    groups = []
    for station in stations:
        x, y = station["coordinates"]
        name = station["id"].split(":")[1]
        for group in groups:
            anchor = group[0]
            if anchor["id"].split(":")[1] != name:
                continue
            ax, ay = anchor["coordinates"]
            if math.hypot((x - ax) * 88_000, (y - ay) * 111_000) <= 125:
                group.append(station)
                break
        else:
            groups.append([station])
    for group in groups:
        offsets = (-16, 16) if len(group) == 2 else (0, -16, 16, -32, 32)
        for index, station in enumerate(group):
            station["shift"] = offsets[index % len(offsets)]


def write_feed(builder, output):
    feed = builder.serialize()
    latest = {route for station in feed["stations"] if LAST in station["months"] for route in station["routes"]}
    if latest != {f"metro-{n}" for n in range(1, 24)}:
        raise ValueError(f"Missing {LAST} routes: {sorted({f'metro-{n}' for n in range(1, 24)} - latest)}")
    output.write_text(json.dumps(feed, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{output.name}: {len(feed['stations'])} stations, {feed['months'][0]} to {feed['months'][-1]}")
    for source, names in sorted(builder.unmapped.items()):
        print(f"  {source} unmatched: {dict(names)}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--with-korail", action="store_true", help="also build the local development feed")
    args = parser.parse_args()
    builder = MetropolitanFeed()
    builder.seoul_card()
    builder.seoul_legacy()
    builder.kric_tables()
    builder.incheon()
    write_feed(builder, PUBLIC / "seoul-ridership.json")
    if args.with_korail:
        builder.korail()
        write_feed(builder, ROOT / "data/seoul-ridership.local.json")


if __name__ == "__main__":
    main()
