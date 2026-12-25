import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { writePmTilesArchive } from "./lib/pmtiles-writer.mjs";

const require = createRequire(import.meta.url);
const GeoJSONVT = (
  await import(pathToFileURL(path.resolve("frontend/node_modules/geojson-vt/src/index.js")).href)
).default;
const vtpbf = require(path.resolve("frontend/node_modules/vt-pbf"));
const { PMTiles } = require(path.resolve("frontend/node_modules/pmtiles"));

const DATA_ROOT = path.resolve("frontend/public/data");
const ZONES_DIR = path.join(DATA_ROOT, "land-zones/korea-20261111");
const SIGUNGU_DIR = path.join(DATA_ROOT, "sigungu");
const OUT_PATH = path.join(ZONES_DIR, "land-zones.pmtiles");

const MIN_Z = 5;
const MAX_Z = 11;

function lonLatToTile(lon, lat, z) {
  const n = 2 ** z;
  const x = Math.max(0, Math.min(n - 1, Math.floor(((lon + 180) / 360) * n)));
  const rad = (lat * Math.PI) / 180;
  const y = Math.max(
    0,
    Math.min(
      n - 1,
      Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n),
    ),
  );
  return [x, y];
}

function featureCollectionBounds(fc) {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  const visit = (coords) => {
    if (typeof coords[0] === "number") {
      if (coords[0] < minX) minX = coords[0];
      if (coords[0] > maxX) maxX = coords[0];
      if (coords[1] < minY) minY = coords[1];
      if (coords[1] > maxY) maxY = coords[1];
    } else {
      for (const c of coords) visit(c);
    }
  };
  for (const f of fc.features) {
    if (f.geometry?.coordinates) visit(f.geometry.coordinates);
  }
  return [minX, minY, maxX, maxY];
}

function loadParentMap() {
  const parentOf = new Map();
  const syntheticParents = new Set();
  for (const f of fs.readdirSync(SIGUNGU_DIR)) {
    if (!f.endsWith(".geojson")) continue;
    const fc = JSON.parse(fs.readFileSync(path.join(SIGUNGU_DIR, f), "utf8"));
    for (const feat of fc.features) {
      const p = feat.properties;
      if (Array.isArray(p.members) && p.members.length > 0) {
        syntheticParents.add(String(p.code));
        for (const member of p.members) {
          parentOf.set(String(member), String(p.code));
        }
      }
    }
  }
  return { parentOf, syntheticParents };
}

function readGzJson(filePath) {
  const raw = zlib.gunzipSync(fs.readFileSync(filePath));
  return JSON.parse(raw.toString("utf8"));
}

function ringArea2(ring) {
  let sum = 0;
  for (let i = 0, n = ring.length; i < n; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % n];
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum) * 0.5;
}

/**
 * Drops sub-pixel polygons in tile space (extent=4096, 1px ≈ 8 units, 1px² ≈ 64 sq-units).
 * Prevents rural fragmented land-zone parcels from bloating low-zoom MVT tiles.
 */
function pruneTinyPolygons(features, minArea) {
  if (minArea <= 0) return features;
  const kept = [];
  for (const feat of features) {
    if (feat.type !== 3 || !Array.isArray(feat.geometry)) {
      kept.push(feat);
      continue;
    }
    const rings = feat.geometry.filter((ring) => ring.length >= 3 && ringArea2(ring) >= minArea);
    if (rings.length > 0) {
      kept.push(rings.length === feat.geometry.length ? feat : { ...feat, geometry: rings });
    }
  }
  return kept;
}

function addGeojsonToTiles(fc, minZ, maxZ, tileFeatures, tolerance, minAreaByZ) {
  if (!fc.features.length) return;
  const [minX, minY, maxX, maxY] = featureCollectionBounds(fc);
  if (!Number.isFinite(minX)) return;

  // Keep `maxZoom: 14` (> maxZ) so geojson-vt applies Douglas-Peucker simplification at every target zoom.
  const index = new GeoJSONVT(fc, {
    maxZoom: 14,
    indexMaxZoom: maxZ,
    indexMaxPoints: 0,
    tolerance,
    extent: 4096,
    buffer: 64,
    lineMetrics: false,
  });

  for (let z = minZ; z <= maxZ; z++) {
    const minArea = minAreaByZ[z] ?? 0;
    const [x0, y0] = lonLatToTile(minX, maxY, z);
    const [x1, y1] = lonLatToTile(maxX, minY, z);
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        const tile = index.getTile(z, x, y);
        if (!tile || !tile.features.length) continue;
        const pruned = pruneTinyPolygons(tile.features, minArea);
        if (!pruned.length) continue;
        const key = `${z}/${x}/${y}`;
        let list = tileFeatures.get(key);
        if (!list) {
          list = [];
          tileFeatures.set(key, list);
        }
        for (const feat of pruned) {
          list.push(feat);
        }
      }
    }
  }
}

class LocalFileSource {
  constructor(filePath) {
    this.filePath = filePath;
    this.fd = fs.openSync(filePath, "r");
  }
  getKey() {
    return this.filePath;
  }
  async getBytes(offset, length) {
    const buf = Buffer.alloc(length);
    const bytesRead = fs.readSync(this.fd, buf, 0, length, offset);
    return { data: buf.buffer.slice(buf.byteOffset, buf.byteOffset + bytesRead) };
  }
  close() {
    fs.closeSync(this.fd);
  }
}

async function main() {
  const t0 = performance.now();
  const { parentOf, syntheticParents } = loadParentMap();
  const regions = fs
    .readdirSync(ZONES_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  const detailInputs = [];
  let skippedOverview = 0;
  let skippedSynthetic = 0;

  for (const regionId of regions) {
    const regDir = path.join(ZONES_DIR, regionId);
    for (const file of fs.readdirSync(regDir).sort()) {
      if (!file.endsWith(".geojson.gz")) continue;
      const code = file.replace(/\.geojson\.gz$/, "");
      const fp = path.join(regDir, file);
      if (code === "overview") {
        skippedOverview++;
      } else if (syntheticParents.has(code)) {
        skippedSynthetic++;
      } else {
        detailInputs.push({ regionId, code, parent: parentOf.get(code) ?? null, fp });
      }
    }
  }

  console.log(
    `Inputs: leafAreas=${detailInputs.length} (deduped overview=${skippedOverview}, syntheticParents=${skippedSynthetic})`,
  );

  // Adaptive tolerance + gentle sub-pixel pruning (geojson-vt simplifies cleanly with maxZoom=14)
  const minAreaByZ = {
    5: 64,
    6: 48,
    7: 32,
    8: 16,
    9: 8,
    10: 0,
    11: 0,
  };
  const passes = [
    { minZ: MIN_Z, maxZ: 9, tolerance: 5 },
    { minZ: 10, maxZ: 10, tolerance: 4 },
    { minZ: 11, maxZ: MAX_Z, tolerance: 3 },
  ];

  const encodedTiles = [];
  for (const pass of passes) {
    const tileFeatures = new Map();
    for (const { regionId, code, parent, fp } of detailInputs) {
      const fc = readGzJson(fp);
      for (const f of fc.features) {
        f.properties = parent
          ? { kind: f.properties.kind, region: regionId, area: code, parent }
          : { kind: f.properties.kind, region: regionId, area: code };
      }
      addGeojsonToTiles(fc, pass.minZ, pass.maxZ, tileFeatures, pass.tolerance, minAreaByZ);
    }
    let count = 0;
    let rawSum = 0;
    for (const [key, features] of tileFeatures.entries()) {
      const [z, x, y] = key.split("/").map(Number);
      const data = Buffer.from(
        vtpbf.fromGeojsonVt({ zones: { features } }, { version: 2, extent: 4096 }),
      );
      if (data.length > 0) {
        encodedTiles.push({ z, x, y, data });
        count++;
        rawSum += data.length;
      }
    }
    tileFeatures.clear();
    console.log(
      `[zones] z${pass.minZ}..z${pass.maxZ} (tol=${pass.tolerance}): ${count} tiles, rawPbf=${(rawSum / 1048576).toFixed(2)} MB`,
    );
  }

  const metadata = {
    name: "Korea Land Zones (2026-11-11)",
    format: "pbf",
    version: "2",
    minzoom: MIN_Z,
    maxzoom: MAX_Z,
    bounds: [124.5, 33.0, 131.0, 38.7],
    center: [127.0, 36.5, 7],
    vector_layers: [
      {
        id: "zones",
        minzoom: MIN_Z,
        maxzoom: MAX_Z,
        fields: { kind: "String", region: "String", area: "String", parent: "String" },
      },
    ],
  };

  console.log(`Writing PMTiles v3 archive (${encodedTiles.length} tiles)...`);
  const summary = writePmTilesArchive({
    outPath: OUT_PATH,
    tiles: encodedTiles,
    metadata,
    bounds: [124.5, 33.0, 131.0, 38.7],
    center: [127.0, 36.5, 7],
    minZoom: MIN_Z,
    maxZoom: MAX_Z,
  });

  // Self-verify using official PMTiles reader
  const source = new LocalFileSource(OUT_PATH);
  try {
    const reader = new PMTiles(source);
    const header = await reader.getHeader();
    const meta = await reader.getMetadata();
    const seoulTile = await reader.getZxy(10, 873, 396);
    const gangnamTile = await reader.getZxy(11, 1746, 793);
    const gbTile = await reader.getZxy(8, 219, 100);
    if (!seoulTile?.data || !gangnamTile?.data || !gbTile?.data) {
      throw new Error(
        `Self-verify missing expected tile: seoul=${!!seoulTile?.data}, gangnam=${!!gangnamTile?.data}, gb=${!!gbTile?.data}`,
      );
    }
    console.log("VERIFY_OK:", {
      specVersion: header.specVersion,
      minZoom: header.minZoom,
      maxZoom: header.maxZoom,
      addressedTiles: header.numAddressedTiles,
      uniqueContents: header.numTileContents,
      layers: meta.vector_layers.map((l) => l.id),
      sampleTileKB: {
        seoulZ10: +(seoulTile.data.byteLength / 1024).toFixed(1),
        gangnamZ11: +(gangnamTile.data.byteLength / 1024).toFixed(1),
        gyeongbukZ8: +(gbTile.data.byteLength / 1024).toFixed(1),
      },
    });
  } finally {
    source.close();
  }

  console.log("ARCHIVE_SUMMARY:", {
    sizeMB: +(summary.totalBytes / 1048576).toFixed(2),
    addressedTiles: summary.addressedTiles,
    tileEntries: summary.tileEntries,
    uniqueTileContents: summary.uniqueTileContents,
    rootDirKB: +(summary.rootDirBytes / 1024).toFixed(2),
    leafDirKB: +(summary.leafDirBytes / 1024).toFixed(2),
    elapsedSec: +((performance.now() - t0) / 1000).toFixed(1),
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
