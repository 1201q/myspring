from argparse import ArgumentParser
import csv
import json
import subprocess
from pathlib import Path


def read_values(path, year, attribute):
    values = {}
    for file in sorted(path.glob("*.csv")) if path.is_dir() else [path]:
        for grid_id, count in read_file(file, year, attribute).items():
            if grid_id in values:
                raise ValueError(f"Duplicate grid ID: {grid_id}")
            values[grid_id] = count
    if not any(value is not None for value in values.values()):
        raise ValueError(f"No counts for {year}/{attribute} in {path}")
    return values


def read_file(path, year, attribute):
    for encoding in ("utf-8-sig", "cp949"):
        try:
            content = path.read_text(encoding=encoding)
            break
        except UnicodeDecodeError:
            continue
    else:
        raise ValueError(f"Cannot decode {path}")

    values = {}
    for line in csv.reader(content.splitlines()):
        if not line or not any(line):
            continue
        if len(line) != 4:
            raise ValueError(f"Expected four SGIS columns in {path}: {line}")
        row_year, grid_id, code, count = (field.strip() for field in line)
        if row_year != str(year) or code != attribute:
            continue
        if not grid_id or grid_id in values:
            raise ValueError(f"Empty or duplicate grid ID in {path}: {grid_id}")
        values[grid_id] = None if count.upper() in ("", "N/A") else int(count)
        if values[grid_id] is not None and values[grid_id] < 0:
            raise ValueError(f"Negative count in {path}: {grid_id}")
    return values


def publish(args):
    import shapefile

    population = read_values(args.population, args.year, "to_in_001")
    workers = read_values(args.workers, args.year, args.worker_code)
    ids = population.keys() | workers.keys()
    rows = {}
    paths = sorted(args.boundary.rglob("*.shp")) if args.boundary.is_dir() else [args.boundary]
    for path in paths:
        if '"EPSG","5179"' not in path.with_suffix(".prj").read_text(encoding="utf-8").replace(" ", ""):
            raise ValueError(f"Expected EPSG:5179: {path}")
        with shapefile.Reader(path) as boundary:
            for record in boundary.iterShapeRecords(fields=[args.grid_id]):
                grid_id = str(record.record[args.grid_id]).strip()
                if grid_id not in ids:
                    continue
                if grid_id in rows:
                    raise ValueError(f"Duplicate grid boundary: {grid_id}")
                x, y, east, north = record.shape.bbox
                if east - x != args.meters or north - y != args.meters or set(record.shape.points) != {
                    (x, y), (x, north), (east, north), (east, y)
                }:
                    raise ValueError(f"Expected a square {args.meters} m cell: {grid_id}")
                rows[grid_id] = [grid_id, x, y, population.get(grid_id), workers.get(grid_id)]
    if ids != rows.keys():
        raise ValueError(f"{len(ids - rows.keys())} grid IDs missing from boundary files")

    frontend = Path(__file__).resolve().parents[1] / "frontend"
    projection = """
import fs from 'node:fs';
import proj4 from 'proj4';
const { meters, rows } = JSON.parse(fs.readFileSync(0, 'utf8'));
const project = proj4('+proj=tmerc +lat_0=38 +lon_0=127.5 +k=0.9996 +x_0=1000000 +y_0=2000000 +ellps=GRS80 +units=m', 'EPSG:4326');
const cells = rows.map(([id, x, y, population, workers]) => {
  const corners = [[x, y], [x + meters, y], [x + meters, y + meters], [x, y + meters]];
  return [id, population, workers, corners.map(point => project.forward(point).map(value => Number(value.toFixed(6))))];
});
process.stdout.write(JSON.stringify(cells));
"""
    result = subprocess.run(
        ["node", "--input-type=module", "-e", projection],
        input=json.dumps({"meters": args.meters, "rows": list(rows.values())}),
        cwd=frontend, capture_output=True, text=True, encoding="utf-8", check=True,
    )
    output = args.output
    output.mkdir(parents=True, exist_ok=True)
    target = output / f"{args.year}.json"
    index_path = output / "index.json"
    if index_path.exists():
        index = json.loads(index_path.read_text(encoding="utf-8-sig"))
        if index["years"] and index.get("meters") != args.meters:
            raise ValueError("Use a separate output directory for a different grid resolution")
    target.write_text(result.stdout, encoding="utf-8")
    years = sorted(
        (int(path.stem) for path in output.glob("*.json") if path.stem.isdecimal()),
        reverse=True,
    )
    index_path.write_text(json.dumps({"meters": args.meters, "years": years}) + "\n", encoding="utf-8")
    print(f"{target}: {len(rows)} cells")


if __name__ == "__main__":
    parser = ArgumentParser(description="Publish SGIS annual grid statistics")
    parser.add_argument("year", type=int)
    parser.add_argument("boundary", type=Path)
    parser.add_argument("population", type=Path)
    parser.add_argument("workers", type=Path)
    parser.add_argument("--meters", type=int, choices=(500, 1000), default=1000)
    parser.add_argument("--grid-id", default="GRID_CD", help="Grid ID field from the boundary DBF")
    parser.add_argument("--worker-code", default="to_em_020", help="Total workers code from the SGIS codebook")
    parser.add_argument(
        "--output",
        type=Path,
        default=Path(__file__).resolve().parents[1] / "data/sgis-grid",
    )
    publish(parser.parse_args())
