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
const PRICE_DIR = path.join(DATA_ROOT, "land-price/202601");
const SIGUNGU_DIR = path.join(DATA_ROOT, "sigungu");
const OUT_PATH = path.join(PRICE_DIR, "land-price.pmtiles");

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
  return JSON.parse(zlib.gunzipSync(fs.readFileSync(filePath)).toString("utf8"));
}

function tileKeysForBounds(bounds, minZ, maxZ) {
  const [minX, minY, maxX, maxY] = bounds;
  const keys = [];
  for (let z = minZ; z <= maxZ; z++) {
    const [x0, y0] = lonLatToTile(minX, maxY, z);
    const [x1, y1] = lonLatToTile(maxX, minY, z);
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        keys.push(`${z}/${x}/${y}`);
      }
    }
  }
  return keys;
}

function unionBounds(tileEntries) {
  let w = Infinity,
    s = Infinity,
    e = -Infinity,
    n = -Infinity;
  for (const [, tw, ts, te, tn] of tileEntries) {
    if (tw < w) w = tw;
    if (ts < s) s = ts;
    if (te > e) e = te;
    if (tn > n) n = tn;
  }
  return [w, s, e, n];
}

function addFeaturesToMap(fc, bounds, minZ, maxZ, tileFeatures, tolerance = 2) {
  if (!fc.features.length) return;
  // Grid cells are tiny 4-vertex rectangles; keep maxZoom=15 so simplification stays gentle & faithful
  const index = new GeoJSONVT(fc, {
    maxZoom: 15,
    indexMaxZoom: maxZ,
    indexMaxPoints: 0,
    tolerance,
    extent: 4096,
    buffer: 32,
    lineMetrics: false,
  });
  const [minX, minY, maxX, maxY] = bounds;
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
        for (const feat of tile.features) {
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
  const catalog = JSON.parse(fs.readFileSync(path.join(PRICE_DIR, "index.json"), "utf8"));
  const regions = Object.keys(catalog.regions).sort();

  // Collect all scope descriptors (fast metadata scan from index.json files)
  const overviewScopes = [];
  const leafScopes500 = [];
  const leafScopes100 = [];

  for (const regionId of regions) {
    const regDir = path.join(PRICE_DIR, regionId);
    if (!fs.existsSync(regDir)) continue;
    for (const sub of fs.readdirSync(regDir).sort()) {
      const subDir = path.join(regDir, sub);
      if (!fs.statSync(subDir).isDirectory()) continue;
      const idxPath = path.join(subDir, "index.json");
      if (!fs.existsSync(idxPath)) continue;
      const tileIdx = JSON.parse(fs.readFileSync(idxPath, "utf8"));

      if (sub === "overview") {
        const list = tileIdx["1000"] || [];
        if (list.length) {
          overviewScopes.push({ regionId, subDir, tiles: list, bounds: unionBounds(list) });
        }
      } else if (!syntheticParents.has(sub)) {
        const parent = parentOf.get(sub) ?? null;
        if (tileIdx["500"]?.length) {
          leafScopes500.push({
            regionId,
            areaCode: sub,
            parent,
            subDir,
            tiles: tileIdx["500"],
            bounds: unionBounds(tileIdx["500"]),
          });
        }
        if (tileIdx["100"]?.length) {
          leafScopes100.push({
            regionId,
            areaCode: sub,
            parent,
            subDir,
            tiles: tileIdx["100"],
            bounds: unionBounds(tileIdx["100"]),
          });
        }
      }
    }
  }

  console.log(
    `Scopes: ov1000=${overviewScopes.length}, leaf500=${leafScopes500.length}, leaf100=${leafScopes100.length}`,
  );

  // Store raw MVT layer buffers per z/x/y for z5..z11 (small enough in memory),
  // and pre-gzipped final buffers directly for z12 (stream-flushed via refCount to keep heap <300MB).
  const multiLayerPbfs = new Map(); // z5..z11: key -> Buffer[]
  const finalGzippedTiles = []; // { z, x, y, data: gzipped Buffer }

  // 1. grid_1000 (z5..z8 — zero overlap with grid_500)
  {
    const tileFeatures = new Map();
    for (const sc of overviewScopes) {
      const allFeats = [];
      for (const [id] of sc.tiles) {
        const fc = readGzJson(path.join(sc.subDir, `${id}.geojson.gz`));
        for (const f of fc.features) {
          allFeats.push({
            type: "Feature",
            geometry: f.geometry,
            properties: { price: f.properties.price, region: sc.regionId },
          });
        }
      }
      addFeaturesToMap(
        { type: "FeatureCollection", features: allFeats },
        sc.bounds,
        5,
        8,
        tileFeatures,
        2,
      );
    }
    let count = 0;
    let rawSum = 0;
    for (const [key, features] of tileFeatures.entries()) {
      const buf = Buffer.from(
        vtpbf.fromGeojsonVt({ grid_1000: { features } }, { version: 2, extent: 4096 }),
      );
      if (buf.length > 0) {
        let arr = multiLayerPbfs.get(key);
        if (!arr) {
          arr = [];
          multiLayerPbfs.set(key, arr);
        }
        arr.push(buf);
        count++;
        rawSum += buf.length;
      }
    }
    tileFeatures.clear();
    console.log(`[grid_1000] z5..z8: ${count} tiles, rawPbf=${(rawSum / 1048576).toFixed(2)} MB`);
  }

  // 2. grid_500 (z9..z11 — zero overlap with grid_1000 and grid_100)
  {
    const tileFeatures = new Map();
    for (const sc of leafScopes500) {
      const allFeats = [];
      for (const [id] of sc.tiles) {
        const fc = readGzJson(path.join(sc.subDir, `${id}.geojson.gz`));
        for (const f of fc.features) {
          allFeats.push({
            type: "Feature",
            geometry: f.geometry,
            properties: sc.parent
              ? { price: f.properties.price, area: sc.areaCode, parent: sc.parent }
              : { price: f.properties.price, area: sc.areaCode },
          });
        }
      }
      addFeaturesToMap(
        { type: "FeatureCollection", features: allFeats },
        sc.bounds,
        9,
        11,
        tileFeatures,
        2,
      );
    }
    let count = 0;
    let rawSum = 0;
    for (const [key, features] of tileFeatures.entries()) {
      const buf = Buffer.from(
        vtpbf.fromGeojsonVt({ grid_500: { features } }, { version: 2, extent: 4096 }),
      );
      if (buf.length > 0) {
        let arr = multiLayerPbfs.get(key);
        if (!arr) {
          arr = [];
          multiLayerPbfs.set(key, arr);
        }
        arr.push(buf);
        count++;
        rawSum += buf.length;
      }
    }
    tileFeatures.clear();
    console.log(`[grid_500] z9..z11: ${count} tiles, rawPbf=${(rawSum / 1048576).toFixed(2)} MB`);
  }

  // Compress z5..z11 multi-layer tiles now and free multiLayerPbfs before z12 streaming
  for (const [key, chunks] of multiLayerPbfs.entries()) {
    const [z, x, y] = key.split("/").map(Number);
    const merged = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks);
    finalGzippedTiles.push({ z, x, y, data: zlib.gzipSync(merged, { level: 9 }) });
  }
  multiLayerPbfs.clear();

  // 3. grid_100 (z12 only — MapLibre overzooms z12 cleanly to z18; refCount stream-flushed)
  {
    const refCount = new Map();
    const scopeKeys = new Map();
    for (const sc of leafScopes100) {
      const keys = tileKeysForBounds(sc.bounds, 12, 12);
      scopeKeys.set(sc, keys);
      for (const k of keys) {
        refCount.set(k, (refCount.get(k) || 0) + 1);
      }
    }

    const tileFeatures = new Map();
    let z12Count = 0;
    let z12GzSum = 0;
    let processedScopes = 0;

    for (const sc of leafScopes100) {
      const allFeats = [];
      for (const [id] of sc.tiles) {
        const fc = readGzJson(path.join(sc.subDir, `${id}.geojson.gz`));
        for (const f of fc.features) {
          allFeats.push({
            type: "Feature",
            geometry: f.geometry,
            properties: sc.parent
              ? { price: f.properties.price, area: sc.areaCode, parent: sc.parent }
              : { price: f.properties.price, area: sc.areaCode },
          });
        }
      }
      addFeaturesToMap(
        { type: "FeatureCollection", features: allFeats },
        sc.bounds,
        12,
        12,
        tileFeatures,
        1,
      );

      // Flush every z12 tile whose last overlapping sigungu just finished
      for (const k of scopeKeys.get(sc)) {
        const left = refCount.get(k) - 1;
        refCount.set(k, left);
        if (left === 0) {
          const features = tileFeatures.get(k);
          if (features && features.length) {
            const [z, x, y] = k.split("/").map(Number);
            const pbf = Buffer.from(
              vtpbf.fromGeojsonVt({ grid_100: { features } }, { version: 2, extent: 4096 }),
            );
            const gz = zlib.gzipSync(pbf, { level: 9 });
            finalGzippedTiles.push({ z, x, y, data: gz });
            z12Count++;
            z12GzSum += gz.length;
          }
          tileFeatures.delete(k);
        }
      }

      processedScopes++;
      if (processedScopes % 50 === 0 || processedScopes === leafScopes100.length) {
        console.log(
          `[grid_100] scopes=${processedScopes}/${leafScopes100.length} flushedTiles=${z12Count} gzMB=${(z12GzSum / 1048576).toFixed(2)} liveBufs=${tileFeatures.size}`,
        );
      }
    }
  }

  const metadata = {
    name: `Korea Land Price Grid (${catalog.reference})`,
    format: "pbf",
    version: "2",
    minzoom: MIN_Z,
    maxzoom: MAX_Z,
    bounds: [124.5, 33.0, 131.0, 38.7],
    center: [127.0, 36.5, 7],
    vector_layers: [
      {
        id: "grid_1000",
        minzoom: 5,
        maxzoom: 8,
        fields: { price: "Number", region: "String" },
      },
      {
        id: "grid_500",
        minzoom: 9,
        maxzoom: 11,
        fields: { price: "Number", area: "String", parent: "String" },
      },
      {
        id: "grid_100",
        minzoom: 12,
        maxzoom: 12,
        fields: { price: "Number", area: "String", parent: "String" },
      },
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
    const gangnamZ11 = await reader.getZxy(11, 1746, 793);
    const gangnamZ12 = await reader.getZxy(12, 3493, 1586);
    if (!ggZ8?.data || !gangnamZ11?.data || !gangnamZ12?.data) {
      throw new Error(
        `Self-verify missing tile: ggZ8=${!!ggZ8?.data}, gnZ11=${!!gangnamZ11?.data}, gnZ12=${!!gangnamZ12?.data}`,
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
        gangnamZ11: +(gangnamZ11.data.byteLength / 1024).toFixed(1),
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
