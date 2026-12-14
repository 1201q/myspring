/**
 * Build 1km, 500m, and 100m SGIS business & worker grid datasets from downloaded SGIS CSV folders.
 *
 * Usage:
 *   node scripts/build-sgis-economy.mjs <sgisdata-directory>
 *
 * Uses 9023 (KSIC 11th revision) for 2023 so 2023 aligns with 2024, and ignores legacy 2023 (KSIC 10th).
 */
import assert from "node:assert/strict";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { gzipSync } from "node:zlib";

const sourceRoot = process.argv[2];
if (!sourceRoot) {
  console.error("Usage: node scripts/build-sgis-economy.mjs <sgisdata-directory>");
  process.exit(1);
}

const OUT_DIR = path.resolve("frontend/public/data/sgis-census/economy");
const YEARS = [2024, 2023, 2022, 2021, 2020, 2019, 2018, 2017, 2016, 2015];
const YEAR_INDEX = new Map(YEARS.map((y, i) => [y, i]));

const E_PREFIX = { 가: 7, 나: 8, 다: 9, 라: 10, 마: 11, 바: 12, 사: 13 };
const N_PREFIX = { 가: 13, 나: 14, 다: 15, 라: 16, 마: 17, 바: 18, 사: 19, 아: 20 };

// Exact EPSG:5179 (Korea 2000 / Unified CS, GRS80) -> WGS84 inverse Transverse Mercator.
const A = 6378137.0;
const F = 1 / 298.257222101;
const E2 = 2 * F - F * F;
const EP2 = E2 / (1 - E2);
const K0 = 0.9996;
const LON0 = (127.5 * Math.PI) / 180;
const LAT0 = (38.0 * Math.PI) / 180;
const X0 = 1000000.0;
const Y0 = 2000000.0;
const E1 = (1 - Math.sqrt(1 - E2)) / (1 + Math.sqrt(1 - E2));
const C_M0 = 1 - E2 / 4 - (3 * E2 * E2) / 64 - (5 * E2 ** 3) / 256;
const C_M2 = (3 * E2) / 8 + (3 * E2 * E2) / 32 + (45 * E2 ** 3) / 1024;
const C_M4 = (15 * E2 * E2) / 256 + (45 * E2 ** 3) / 1024;
const C_M6 = (35 * E2 ** 3) / 3072;
const M0 =
  A * (C_M0 * LAT0 - C_M2 * Math.sin(2 * LAT0) + C_M4 * Math.sin(4 * LAT0) - C_M6 * Math.sin(6 * LAT0));

function toWgs84(E, N) {
  const m = M0 + (N - Y0) / K0;
  const mu = m / (A * C_M0);
  const phi1 =
    mu +
    ((3 * E1) / 2 - (27 * E1 ** 3) / 32) * Math.sin(2 * mu) +
    ((21 * E1 * E1) / 16 - (55 * E1 ** 4) / 32) * Math.sin(4 * mu) +
    ((151 * E1 ** 3) / 96) * Math.sin(6 * mu) +
    ((1097 * E1 ** 4) / 512) * Math.sin(8 * mu);
  const sin1 = Math.sin(phi1);
  const cos1 = Math.cos(phi1);
  const tan1 = Math.tan(phi1);
  const sin2 = sin1 * sin1;
  const N1 = A / Math.sqrt(1 - E2 * sin2);
  const T1 = tan1 * tan1;
  const C1 = EP2 * cos1 * cos1;
  const R1 = (A * (1 - E2)) / Math.pow(1 - E2 * sin2, 1.5);
  const D = (E - X0) / (N1 * K0);
  const D2 = D * D;
  const D4 = D2 * D2;
  const D6 = D4 * D2;
  const lat =
    phi1 -
    ((N1 * tan1) / R1) *
      (D2 / 2 -
        ((5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * EP2) * D4) / 24 +
        ((61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * EP2 - 3 * C1 * C1) * D6) / 720);
  const lon =
    LON0 +
    (D -
      ((1 + 2 * T1 + C1) * D2 * D) / 6 +
      ((5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * EP2 + 24 * T1 * T1) * D4 * D) / 120) /
      cos1;
  return [
    Math.round(((lon * 180) / Math.PI) * 1e6) / 1e6,
    Math.round(((lat * 180) / Math.PI) * 1e6) / 1e6,
  ];
}

function cellCorners(E, N, meters) {
  return [
    toWgs84(E, N),
    toWgs84(E + meters, N),
    toWgs84(E + meters, N + meters),
    toWgs84(E, N + meters),
  ];
}

function parseGridId(id, scale) {
  const ep = E_PREFIX[id[0]];
  const np = N_PREFIX[id[1]];
  if (ep === undefined || np === undefined) throw new Error(`Unknown grid prefix: ${id}`);
  const rest = id.slice(2);
  if (scale === 1000) {
    assert.match(rest, /^\d{4}$/, `Invalid 1K grid ID: ${id}`);
    return [ep * 100000 + Number(rest.slice(0, 2)) * 1000, np * 100000 + Number(rest.slice(2, 4)) * 1000];
  }
  if (scale === 500) {
    assert.match(rest, /^\d{2}[ab]\d{2}[ab]$/, `Invalid 500M grid ID: ${id}`);
    return [
      ep * 100000 + Number(rest.slice(0, 2)) * 1000 + (rest[2] === "b" ? 500 : 0),
      np * 100000 + Number(rest.slice(3, 5)) * 1000 + (rest[5] === "b" ? 500 : 0),
    ];
  }
  assert.match(rest, /^\d{6}$/, `Invalid 100M grid ID: ${id}`);
  return [ep * 100000 + Number(rest.slice(0, 3)) * 100, np * 100000 + Number(rest.slice(3, 6)) * 100];
}

async function findCsvFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...(await findCsvFiles(full)));
    } else if (entry.isFile() && entry.name.endsWith(".csv")) {
      results.push({ name: entry.name, path: full });
    }
  }
  return results;
}

const FILE_RE = /^(\d{4})년_(종사자|사업체)_([가-힣]{2})_(100M|500M|1K)\.csv$/;
const SCALE_MAP = { "1K": 1000, "500M": 500, "100M": 100 };
const CODE_FOR_KIND = { 종사자: "to_em_020", 사업체: "to_fa_010" };
const TILE_METERS = { 500: 20000, 100: 5000 };

const allFiles = await findCsvFiles(sourceRoot);
const byScale = { 1000: [], 500: [], 100: [] };
let skippedLegacy2023 = 0;

for (const file of allFiles) {
  const m = FILE_RE.exec(file.name);
  if (!m) continue;
  const [, rawYear, kind, , scaleTag] = m;
  if (rawYear === "2023") {
    skippedLegacy2023++;
    continue;
  }
  const year = rawYear === "9023" ? 2023 : Number(rawYear);
  const yearIndex = YEAR_INDEX.get(year);
  if (yearIndex === undefined) continue;
  byScale[SCALE_MAP[scaleTag]].push({
    path: file.path,
    year,
    yearIndex,
    kind,
    targetCode: CODE_FOR_KIND[kind],
  });
}

console.log(
  `Discovered CSVs: 1km=${byScale[1000].length}, 500m=${byScale[500].length}, 100m=${byScale[100].length} (skipped ${skippedLegacy2023} legacy KSIC-10 2023 files)`,
);
assert.ok(byScale[1000].length > 0 && byScale[500].length > 0 && byScale[100].length > 0, "Missing SGIS CSVs");

const decoder = new TextDecoder("euc-kr");

function printQuantiles(label, values) {
  const pos = values.filter((v) => v !== null && v > 0).sort((a, b) => a - b);
  const zeros = values.filter((v) => v === 0).length;
  const q = (p) => pos[Math.min(pos.length - 1, Math.floor(pos.length * p))] ?? 0;
  console.log(
    `  ${label}: pos=${pos.length}, masked0=${zeros}, p50=${q(0.5)}, p75=${q(0.75)}, p90=${q(0.9)}, p95=${q(0.95)}, p99=${q(0.99)}, max=${pos.at(-1) ?? 0}`,
  );
}

async function loadScale(scale) {
  // key = BigInt(E) * 10_000_000n + BigInt(N) -> { E, N, w: Array(10), b: Array(10) }
  const cells = new Map();
  for (const file of byScale[scale]) {
    const raw = await readFile(file.path);
    const text = decoder.decode(raw);
    const isWorker = file.kind === "종사자";
    const targetCode = file.targetCode;
    const yi = file.yearIndex;
    let start = 0;
    while (start < text.length) {
      let end = text.indexOf("\n", start);
      if (end < 0) end = text.length;
      const line = text.slice(start, end).trim();
      start = end + 1;
      if (!line) continue;
      const c1 = line.indexOf(",");
      const c2 = line.indexOf(",", c1 + 1);
      const c3 = line.indexOf(",", c2 + 1);
      if (c1 < 0 || c2 < 0 || c3 < 0) continue;
      if (line.slice(c2 + 1, c3) !== targetCode) continue;
      const valRaw = line.slice(c3 + 1).trim();
      if (!valRaw || valRaw === "N/A") continue;
      const val = Number(valRaw);
      assert.ok(Number.isSafeInteger(val) && val >= 0, `Invalid value in ${file.path}: ${line}`);
      const gridId = line.slice(c1 + 1, c2);
      const [E, N] = parseGridId(gridId, scale);
      const key = E * 10000000 + N;
      let entry = cells.get(key);
      if (!entry) {
        entry = {
          E,
          N,
          w: new Array(YEARS.length).fill(null),
          b: new Array(YEARS.length).fill(null),
        };
        cells.set(key, entry);
      }
      if (isWorker) entry.w[yi] = val;
      else entry.b[yi] = val;
    }
  }
  return cells;
}

await rm(OUT_DIR, { recursive: true, force: true });
await mkdir(OUT_DIR, { recursive: true });

// 1. Build 1km dataset
console.log("Processing 1km...");
const cells1k = await loadScale(1000);
const sorted1k = [...cells1k.values()].sort((a, b) => a.E - b.E || a.N - b.N);
const corners1k = sorted1k.map(({ E, N }) => cellCorners(E, N, 1000));
await writeFile(
  path.join(OUT_DIR, "cells.json.gzip"),
  gzipSync(Buffer.from(JSON.stringify(corners1k)), { level: 9 }),
);
for (let yi = 0; yi < YEARS.length; yi++) {
  const year = YEARS[yi];
  const workers = sorted1k.map((c) => c.w[yi]);
  const businesses = sorted1k.map((c) => c.b[yi]);
  await writeFile(path.join(OUT_DIR, `workers-${year}.json`), JSON.stringify(workers));
  await writeFile(path.join(OUT_DIR, `businesses-${year}.json`), JSON.stringify(businesses));
  if (year === 2024) {
    printQuantiles("1km 2024 workers", workers);
    printQuantiles("1km 2024 businesses", businesses);
  }
}
console.log(`  1km written: ${sorted1k.length} cells`);

// 2. Build 500m and 100m tiled datasets
for (const scale of [500, 100]) {
  console.log(`Processing ${scale}m...`);
  const cells = await loadScale(scale);
  const tileSize = TILE_METERS[scale];
  const tiles = new Map();
  const w2024 = [];
  const b2024 = [];

  for (const entry of cells.values()) {
    w2024.push(entry.w[0]);
    b2024.push(entry.b[0]);
    const tx = Math.floor(entry.E / tileSize);
    const ty = Math.floor(entry.N / tileSize);
    const id = `${tx}-${ty}`;
    let list = tiles.get(id);
    if (!list) {
      list = [];
      tiles.set(id, list);
    }
    list.push(entry);
  }

  printQuantiles(`${scale}m 2024 workers`, w2024);
  printQuantiles(`${scale}m 2024 businesses`, b2024);

  const dir = path.join(OUT_DIR, `grid-${scale}m`);
  await mkdir(dir, { recursive: true });
  const tileIndex = [];
  let totalBytes = 0;

  for (const [id, list] of [...tiles.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    list.sort((a, b) => a.E - b.E || a.N - b.N);
    let west = Infinity,
      south = Infinity,
      east = -Infinity,
      north = -Infinity;
    const rows = list.map(({ E, N, w, b }) => {
      const corners = cellCorners(E, N, scale);
      for (const [lng, lat] of corners) {
        if (lng < west) west = lng;
        if (lng > east) east = lng;
        if (lat < south) south = lat;
        if (lat > north) north = lat;
      }
      return [corners, w, b];
    });
    const gz = gzipSync(Buffer.from(JSON.stringify(rows)), { level: 6 });
    totalBytes += gz.length;
    await writeFile(path.join(dir, `${id}.json.gzip`), gz);
    tileIndex.push([id, west, south, east, north]);
  }

  await writeFile(path.join(dir, "index.json"), JSON.stringify(tileIndex));
  console.log(
    `  ${scale}m written: ${cells.size} cells across ${tileIndex.length} tiles (${(totalBytes / 1048576).toFixed(2)} MB gzipped)`,
  );
}

await writeFile(
  path.join(OUT_DIR, "index.json"),
  JSON.stringify({
    years: YEARS,
    year2023Classification: "KSIC-11 (9023)",
    metrics: ["workers", "businesses"],
  }) + "\n",
);

console.log(`DONE -> ${OUT_DIR}`);
