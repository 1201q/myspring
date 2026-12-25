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
const SGIS_DIR = path.join(DATA_ROOT, "sgis-census");
const ECO_DIR = path.join(SGIS_DIR, "economy");
const SIGUNGU_DIR = path.join(DATA_ROOT, "sigungu");
const OUT_PATH = path.join(SGIS_DIR, "sgis-census.pmtiles");

const MIN_Z = 5;
const MAX_Z = 12;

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

function readGzipJson(fp) {
  return JSON.parse(zlib.gunzipSync(fs.readFileSync(fp)).toString("utf8"));
}

function cornerKey(corners) {
  return `${corners[0][0].toFixed(6)},${corners[0][1].toFixed(6)}`;
}

// --- Fast spatial index for assigning (region, area, parent) to every grid cell ---
function pointInRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0],
      yi = ring[i][1];
    const xj = ring[j][0],
      yj = ring[j][1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function pointInPolygon(x, y, rings) {
  if (!pointInRing(x, y, rings[0])) return false;
  for (let i = 1; i < rings.length; i++) {
    if (pointInRing(x, y, rings[i])) return false;
  }
  return true;
}

function buildSigunguSpatialIndex() {
  const parentOf = new Map();
  const leafPolys = [];

  for (const f of fs.readdirSync(SIGUNGU_DIR).sort()) {
    if (!f.endsWith(".geojson")) continue;
    const regionId = f.replace(/-\d+\.geojson$/, "");
    const fc = JSON.parse(fs.readFileSync(path.join(SIGUNGU_DIR, f), "utf8"));
    for (const feat of fc.features) {
      const p = feat.properties;
      if (Array.isArray(p.members) && p.members.length) {
        for (const m of p.members) parentOf.set(String(m), String(p.code));
      }
    }
    for (const feat of fc.features) {
      const p = feat.properties;
      if (Array.isArray(p.members) && p.members.length) continue; // skip synthetic parent
      const polys =
        feat.geometry.type === "Polygon" ? [feat.geometry.coordinates] : feat.geometry.coordinates;
      let minX = Infinity,
        minY = Infinity,
        maxX = -Infinity,
        maxY = -Infinity;
      for (const rings of polys) {
        for (const [x, y] of rings[0]) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
      leafPolys.push({
        region: regionId,
        area: String(p.code),
        parent: null, // filled below
        bbox: [minX, minY, maxX, maxY],
        polys,
      });
    }
  }

  for (const item of leafPolys) {
    item.parent = parentOf.get(item.area) ?? null;
  }

  // Coarse 0.2-degree grid bucket index for O(1) candidate lookup
  const STEP = 0.2;
  const buckets = new Map();
  for (const item of leafPolys) {
    const [w, s, e, n] = item.bbox;
    const gx0 = Math.floor(w / STEP),
      gx1 = Math.floor(e / STEP);
    const gy0 = Math.floor(s / STEP),
      gy1 = Math.floor(n / STEP);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gy = gy0; gy <= gy1; gy++) {
        const key = `${gx},${gy}`;
        let arr = buckets.get(key);
        if (!arr) {
          arr = [];
          buckets.set(key, arr);
        }
        arr.push(item);
      }
    }
  }

  function findAtPoint(x, y) {
    const cands = buckets.get(`${Math.floor(x / STEP)},${Math.floor(y / STEP)}`);
    if (!cands) return null;
    for (const item of cands) {
      const [w, s, e, n] = item.bbox;
      if (x < w || x > e || y < s || y > n) continue;
      for (const rings of item.polys) {
        if (pointInPolygon(x, y, rings)) return item;
      }
    }
    return null;
  }

  return function assignAdmin(corners) {
    // Try centroid first (hits >99% of cells immediately), then 4 corners for border cells
    let cx = 0,
      cy = 0;
    for (const [x, y] of corners) {
      cx += x;
      cy += y;
    }
    cx /= corners.length;
    cy /= corners.length;
    let match = findAtPoint(cx, cy);
    if (!match) {
      for (const [x, y] of corners) {
        match = findAtPoint(x, y);
        if (match) break;
      }
    }
    return match;
  };
}

function buildFeature(corners, admin, popSeries, wSeries, bSeries, years) {
  const props = {};
  if (admin) {
    props.r = admin.region;
    props.a = admin.area;
    if (admin.parent) props.p = admin.parent;
  }
  let hasAny = false;
  for (let i = 0; i < years.length; i++) {
    const yy = String(years[i]).slice(2);
    const pv = popSeries ? popSeries[i] : null;
    if (pv !== null && pv !== undefined) {
      props[`p${yy}`] = pv;
      hasAny = true;
    }
    const wv = wSeries ? wSeries[i] : null;
    if (wv !== null && wv !== undefined) {
      props[`w${yy}`] = wv;
      hasAny = true;
    }
    const bv = bSeries ? bSeries[i] : null;
    if (bv !== null && bv !== undefined) {
      props[`b${yy}`] = bv;
      hasAny = true;
    }
  }
  if (!hasAny) return null;
  return {
    type: "Feature",
    properties: props,
    geometry: { type: "Polygon", coordinates: [[...corners, corners[0]]] },
  };
}

function addFeaturesToTileMap(features, minZ, maxZ, tileFeatures, tolerance = 1) {
  if (!features.length) return;
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const f of features) {
    for (const [x, y] of f.geometry.coordinates[0]) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  const index = new GeoJSONVT(
    { type: "FeatureCollection", features },
    {
      maxZoom: 15,
      indexMaxZoom: maxZ,
      indexMaxPoints: 0,
      tolerance,
      extent: 4096,
      buffer: 32,
      lineMetrics: false,
    },
  );
  for (let z = minZ; z <= maxZ; z++) {
    const [x0, y0] = lonLatToTile(minX, maxY, z);
    const [x1, y1] = lonLatToTile(maxX, minY, z);
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        const tile = index.getTile(z, x, y);
        if (!tile || !tile.features.length) continue;
        const key = `${z}/${x}/${y}`;
        let list = tileFeatures.get(key);
        if (!list) {
          list = [];
          tileFeatures.set(key, list);
        }
        for (const feat of tile.features) list.push(feat);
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
  const popIndex = JSON.parse(fs.readFileSync(path.join(SGIS_DIR, "index.json"), "utf8"));
  const ecoIndex = JSON.parse(fs.readFileSync(path.join(ECO_DIR, "index.json"), "utf8"));
  const years = popIndex.years;
  if (JSON.stringify(years) !== JSON.stringify(ecoIndex.years)) {
    throw new Error("Pop/Eco year mismatch");
  }

  const assignAdmin = buildSigunguSpatialIndex();
  const finalGzippedTiles = [];

  // 1. grid_1000 (z5..z8 — zero overlap)
  {
    const popCorners = readGzipJson(path.join(SGIS_DIR, "cells.json.gzip"));
    const popByYear = years.map((y) =>
      JSON.parse(fs.readFileSync(path.join(SGIS_DIR, `grid-${y}.json`), "utf8")),
    );
    const ecoCorners = readGzipJson(path.join(ECO_DIR, "cells.json.gzip"));
    const wByYear = years.map((y) =>
      JSON.parse(fs.readFileSync(path.join(ECO_DIR, `workers-${y}.json`), "utf8")),
    );
    const bByYear = years.map((y) =>
      JSON.parse(fs.readFileSync(path.join(ECO_DIR, `businesses-${y}.json`), "utf8")),
    );

    const joined = new Map();
    for (let i = 0; i < popCorners.length; i++) {
      const corners = popCorners[i];
      const pSeries = years.map((_, yi) => popByYear[yi][i]);
      joined.set(cornerKey(corners), { corners, pSeries, wSeries: null, bSeries: null });
    }
    for (let i = 0; i < ecoCorners.length; i++) {
      const corners = ecoCorners[i];
      const k = cornerKey(corners);
      const wSeries = years.map((_, yi) => wByYear[yi][i]);
      const bSeries = years.map((_, yi) => bByYear[yi][i]);
      const ex = joined.get(k);
      if (ex) {
        ex.wSeries = wSeries;
        ex.bSeries = bSeries;
      } else {
        joined.set(k, { corners, pSeries: null, wSeries, bSeries });
      }
    }

    const features = [];
    for (const entry of joined.values()) {
      const admin = assignAdmin(entry.corners);
      const f = buildFeature(entry.corners, admin, entry.pSeries, entry.wSeries, entry.bSeries, years);
      if (f) features.push(f);
    }
    joined.clear();

    const tileFeatures = new Map();
    addFeaturesToTileMap(features, 5, 8, tileFeatures, 2);
    let gzSum = 0;
    for (const [key, list] of tileFeatures.entries()) {
      const [z, x, y] = key.split("/").map(Number);
      const pbf = Buffer.from(vtpbf.fromGeojsonVt({ grid_1000: { features: list } }, { version: 2, extent: 4096 }));
      const gz = zlib.gzipSync(pbf, { level: 9 });
      finalGzippedTiles.push({ z, x, y, data: gz });
      gzSum += gz.length;
    }
    console.log(
      `[grid_1000] z5..z8: cells=${features.length} tiles=${tileFeatures.size} gzMB=${(gzSum / 1048576).toFixed(2)}`,
    );
    tileFeatures.clear();
  }

  // Helper to spatially join pop & eco fine tiles per target z/x/y tile before MVT encoding.
  // (Pop and eco source manifests use different tile ID naming conventions, so joining by
  // exact SW corner inside each target z/x/y tile guarantees 100% accurate jobRatio pairing
  // and eliminates duplicate polygons.)
  function buildFineScale({ scaleName, popDir, ecoDir, minZ, maxZ, tolerance }) {
    const popIdx = JSON.parse(fs.readFileSync(path.join(popDir, "index.json"), "utf8"));
    const ecoIdx = JSON.parse(fs.readFileSync(path.join(ecoDir, "index.json"), "utf8"));

    // Build reverse map: target z/x/y -> { popFiles: Set<string>, ecoFiles: Set<string> }
    // Using the coarse z=minZ tile as spatial bucket lets us join every cell once and emit
    // all target zooms (minZ..maxZ) with zero memory accumulation!
    const bucketToSources = new Map();
    const addToBuckets = (idxList, kind) => {
      for (const [id, w, s, e, n] of idxList) {
        const [x0, y0] = lonLatToTile(w, n, minZ);
        const [x1, y1] = lonLatToTile(e, s, minZ);
        for (let x = x0; x <= x1; x++) {
          for (let y = y0; y <= y1; y++) {
            const bk = `${minZ}/${x}/${y}`;
            let b = bucketToSources.get(bk);
            if (!b) {
              b = { z: minZ, x, y, popIds: [], ecoIds: [] };
              bucketToSources.set(bk, b);
            }
            if (kind === "pop") b.popIds.push(id);
            else b.ecoIds.push(id);
          }
        }
      }
    };
    addToBuckets(popIdx, "pop");
    addToBuckets(ecoIdx, "eco");

    const buckets = [...bucketToSources.values()];
    const popCache = new Map();
    const ecoCache = new Map();
    // Precompute how many buckets reference each source file so we can evict cache immediately
    const popRef = new Map();
    const ecoRef = new Map();
    for (const b of buckets) {
      for (const id of b.popIds) popRef.set(id, (popRef.get(id) || 0) + 1);
      for (const id of b.ecoIds) ecoRef.set(id, (ecoRef.get(id) || 0) + 1);
    }

    let totalCells = 0;
    let joinedBoth = 0;
    let flushedTiles = 0;
    let gzSum = 0;

    for (let bi = 0; bi < buckets.length; bi++) {
      const b = buckets[bi];
      const joined = new Map();

      for (const id of b.popIds) {
        let rows = popCache.get(id);
        if (!rows) {
          rows = readGzipJson(path.join(popDir, `${id}.json.gzip`));
          if (popRef.get(id) > 1) popCache.set(id, rows);
        }
        const left = popRef.get(id) - 1;
        popRef.set(id, left);
        if (left === 0) popCache.delete(id);

        for (const [corners, pSeries] of rows) {
          // Only include cells whose SW corner falls in or near this bucket's tile
          const [cx, cy] = lonLatToTile(corners[0][0], corners[0][1], b.z);
          if (Math.abs(cx - b.x) > 1 || Math.abs(cy - b.y) > 1) continue;
          joined.set(cornerKey(corners), { corners, pSeries, wSeries: null, bSeries: null });
        }
      }

      for (const id of b.ecoIds) {
        let rows = ecoCache.get(id);
        if (!rows) {
          rows = readGzipJson(path.join(ecoDir, `${id}.json.gzip`));
          if (ecoRef.get(id) > 1) ecoCache.set(id, rows);
        }
        const left = ecoRef.get(id) - 1;
        ecoRef.set(id, left);
        if (left === 0) ecoCache.delete(id);

        for (const [corners, wSeries, bSeries] of rows) {
          const [cx, cy] = lonLatToTile(corners[0][0], corners[0][1], b.z);
          if (Math.abs(cx - b.x) > 1 || Math.abs(cy - b.y) > 1) continue;
          const k = cornerKey(corners);
          const ex = joined.get(k);
          if (ex) {
            ex.wSeries = wSeries;
            ex.bSeries = bSeries;
          } else {
            joined.set(k, { corners, pSeries: null, wSeries, bSeries });
          }
        }
      }

      const features = [];
      for (const cell of joined.values()) {
        if (cell.pSeries && cell.wSeries) joinedBoth++;
        const admin = assignAdmin(cell.corners);
        const f = buildFeature(cell.corners, admin, cell.pSeries, cell.wSeries, cell.bSeries, years);
        if (f) features.push(f);
      }
      joined.clear();

      if (features.length) {
        totalCells += features.length;
        const index = new GeoJSONVT(
          { type: "FeatureCollection", features },
          {
            maxZoom: 15,
            indexMaxZoom: maxZ,
            indexMaxPoints: 0,
            tolerance,
            extent: 4096,
            buffer: 32,
            lineMetrics: false,
          },
        );
        // Emit only tiles strictly inside this bucket (b.z, b.x, b.y) and its children up to maxZ
        for (let z = minZ; z <= maxZ; z++) {
          const scale = 1 << (z - minZ);
          const xStart = b.x * scale;
          const yStart = b.y * scale;
          for (let dx = 0; dx < scale; dx++) {
            for (let dy = 0; dy < scale; dy++) {
              const x = xStart + dx;
              const y = yStart + dy;
              const tile = index.getTile(z, x, y);
              if (!tile || !tile.features.length) continue;
              const pbf = Buffer.from(
                vtpbf.fromGeojsonVt({ [scaleName]: { features: tile.features } }, { version: 2, extent: 4096 }),
              );
              if (pbf.length > 0) {
                const gz = zlib.gzipSync(pbf, { level: 9 });
                finalGzippedTiles.push({ z, x, y, data: gz });
                flushedTiles++;
                gzSum += gz.length;
              }
            }
          }
        }
      }

      if ((bi + 1) % 100 === 0 || bi + 1 === buckets.length) {
        console.log(
          `[${scaleName}] buckets=${bi + 1}/${buckets.length} cells=${totalCells} joinedBoth=${joinedBoth} flushed=${flushedTiles} gzMB=${(gzSum / 1048576).toFixed(2)}`,
        );
      }
    }
  }

  // 2. grid_500 (z9..z11 — zero overlap)
  buildFineScale({
    scaleName: "grid_500",
    popDir: path.join(SGIS_DIR, "grid-500m"),
    ecoDir: path.join(ECO_DIR, "grid-500m"),
    minZ: 9,
    maxZ: 11,
    tolerance: 2,
  });

  // 3. grid_100 (z12 only — zero overlap, avoids z11 over-fetching neighboring districts)
  buildFineScale({
    scaleName: "grid_100",
    popDir: path.join(SGIS_DIR, "grid-100m"),
    ecoDir: path.join(ECO_DIR, "grid-100m"),
    minZ: 12,
    maxZ: 12,
    tolerance: 1,
  });

  const fieldSchema = { r: "String", a: "String", p: "String" };
  for (const y of years) {
    const yy = String(y).slice(2);
    fieldSchema[`p${yy}`] = "Number";
    fieldSchema[`w${yy}`] = "Number";
    fieldSchema[`b${yy}`] = "Number";
  }

  const metadata = {
    name: "Korea SGIS Census Grid (2015-2024)",
    format: "pbf",
    version: "2",
    minzoom: MIN_Z,
    maxzoom: MAX_Z,
    bounds: [124.5, 33.0, 131.0, 38.7],
    center: [127.0, 36.5, 7],
    vector_layers: [
      { id: "grid_1000", minzoom: 5, maxzoom: 8, fields: fieldSchema },
      { id: "grid_500", minzoom: 9, maxzoom: 11, fields: fieldSchema },
      { id: "grid_100", minzoom: 12, maxzoom: 12, fields: fieldSchema },
    ],
  };

  console.log(`Writing PMTiles v3 archive (${finalGzippedTiles.length} tiles)...`);
  const summary = writePmTilesArchive({
    outPath: OUT_PATH,
    tiles: finalGzippedTiles,
    metadata,
    bounds: [124.5, 33.0, 131.0, 38.7],
    center: [127.0, 36.5, 7],
    minZoom: MIN_Z,
    maxZoom: MAX_Z,
    preCompressed: true,
  });

  // Self-verify using official PMTiles reader
  const source = new LocalFileSource(OUT_PATH);
  try {
    const reader = new PMTiles(source);
    const header = await reader.getHeader();
    const meta = await reader.getMetadata();
    const ggZ8 = await reader.getZxy(8, 218, 99);
    const seoulZ10 = await reader.getZxy(10, 873, 396);
    const gangnamZ12 = await reader.getZxy(12, 3493, 1586);
    if (!ggZ8?.data || !seoulZ10?.data || !gangnamZ12?.data) {
      throw new Error(
        `Self-verify missing tile: ggZ8=${!!ggZ8?.data}, seoulZ10=${!!seoulZ10?.data}, gnZ12=${!!gangnamZ12?.data}`,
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
        gyeonggiZ8: +(ggZ8.data.byteLength / 1024).toFixed(1),
        seoulZ10: +(seoulZ10.data.byteLength / 1024).toFixed(1),
        gangnamZ12: +(gangnamZ12.data.byteLength / 1024).toFixed(1),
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
