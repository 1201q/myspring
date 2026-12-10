"""Attach R-ONE vacancy rates to the existing commercial market GeoJSON files."""

import argparse
import csv
import json
import re
from decimal import Decimal
from pathlib import Path


PERIODS = {
    "2019q1-2019q4": "2019년",
    "2020q1-2020q4": "2020년",
    "2021q1-2021q4": "2021년",
    "2022q1-2024q2": "2022년~",
    "2024q3-2026q2": "2024년3분기~",
}
KINDS = {"complex": "집합", "small": "소규모", "large": "중대형"}
SEOUL_SUMMARIES = {"도심", "강남", "영등포신촌", "기타"}
QUARTER = re.compile(r"(\d{4})년 ([1-4])분기")


def read_vacancies(directory, period, label):
    filename = directory / f"임대동향 지역별 공실률({period})_{label} 상가.txt"
    with filename.open(encoding="utf-8-sig", newline="") as source:
        header, metric, units, *rows = list(csv.reader(source))
    quarters = [
        f"{match[1]}q{match[2]}"
        for title in header[4:]
        if (match := QUARTER.fullmatch(title))
    ]
    if len(quarters) != len(header) - 4 or set(metric[4:]) != {"공실률"} or set(units[4:]) != {"%"}:
        raise ValueError(f"{filename.name}: unexpected period, measure, or units")
    rates = {}
    for _, province, group, name, *values in rows:
        if name == province or (province == "서울" and group == name and name in SEOUL_SUMMARIES):
            continue
        if name == "(하위)제주":
            name = "제주"
        if (province, name) in rates:
            raise ValueError(f"{filename.name}: duplicate market {province} {name}")
        rates[province, name] = {}
        for quarter, raw in zip(quarters, values, strict=True):
            if raw.strip() in {"", "-", "–", "…", "..."}:
                continue
            rate = Decimal(raw) * 10
            if rate < 0 or rate > 1000 or rate != rate.to_integral_value():
                raise ValueError(f"{filename.name}: invalid rate {raw!r}")
            rates[province, name][quarter] = int(rate)
    return rates


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("downloads", type=Path)
    parser.add_argument("--data", type=Path, default=Path("frontend/public/data"))
    args = parser.parse_args()
    for suffix, period in PERIODS.items():
        measures = {
            kind: read_vacancies(args.downloads, period, label)
            for kind, label in KINDS.items()
            if kind != "complex" or suffix >= "2022"
        }
        variants = ("", "-complex") if period == "2020년" else ("",)
        files = {
            variant: json.loads((args.data / f"national-commercial-rents-{suffix}{variant}.geojson").read_text(encoding="utf-8"))
            for variant in variants
        }
        rent_markets = {kind: set() for kind in KINDS}
        for dataset in files.values():
            for feature in dataset["features"]:
                market = feature["properties"]
                for key, value in market.items():
                    kind, _, _ = key.partition("_")
                    if kind in KINDS and value is not None:
                        rent_markets[kind].add((market["region"], market["name"]))
        for kind, rows in measures.items():
            if rows.keys() != rent_markets[kind]:
                raise ValueError(f"{period} {kind}: vacancy and rent market rosters differ")
        for variant, dataset in files.items():
            published = 0
            for feature in dataset["features"]:
                market = feature["properties"]
                area = market["region"], market["name"]
                for key in list(market):
                    kind, _, quarter = key.partition("_")
                    if kind in KINDS:
                        rate = measures.get(kind, {}).get(area, {}).get(quarter)
                        market[f"vacancy_{key}"] = rate
                        published += rate is not None
            path = args.data / f"national-commercial-rents-{suffix}{variant}.geojson"
            path.write_text(json.dumps(dataset, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
            print(f"{path.name}: {published} published vacancy rates")


if __name__ == "__main__":
    main()
