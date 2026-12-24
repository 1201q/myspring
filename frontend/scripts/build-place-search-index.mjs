// Builds a lightweight nationwide place search index (시도, 시군구/일반구, 행정동) from the
// local boundary GeoJSONs. No network access.
//
// Output: public/data/place-search-index-20261001.json
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { polygonsOf, ringBounds } from "../src/lib/geo.ts";

const version = "20261001";
const dataDir = new URL("../public/data/", import.meta.url);

function round4(n) {
  return Math.round(n * 1e4) / 1e4;
}

function geometryBbox(geometry) {
  const [w, s, e, n] = ringBounds(polygonsOf(geometry).map(([shell]) => shell));
  return [round4(w), round4(s), round4(e), round4(n)];
}

const regionsGeo = JSON.parse(await readFile(new URL(`regions-${version}.geojson`, dataDir)));
const sigunguSource = JSON.parse(await readFile(new URL("sigungu/source.json", dataDir)));
const dongSource = JSON.parse(await readFile(new URL("dongs/source.json", dataDir)));

const regionOrder = new Map(regionsGeo.features.map((f, i) => [f.properties.id, i]));

const regions = regionsGeo.features.map((f) => [
  f.properties.id,
  f.properties.name,
  f.properties.sourceName,
  geometryBbox(f.geometry),
]);

const areas = [];
const sortedSigunguAssets = [...sigunguSource.assets].sort(
  (a, b) => (regionOrder.get(a.regionId) ?? 99) - (regionOrder.get(b.regionId) ?? 99),
);
for (const { regionId, filename } of sortedSigunguAssets) {
  const geo = JSON.parse(await readFile(new URL(`sigungu/${filename}`, dataDir)));
  for (const f of geo.features) {
    const p = f.properties;
    areas.push([regionId, p.code, p.name, p.label, p.kind, p.parent ?? null, geometryBbox(f.geometry)]);
  }
}

const dongs = [];
const sortedDongAssets = [...dongSource.assets].sort(
  (a, b) => (regionOrder.get(a.regionId) ?? 99) - (regionOrder.get(b.regionId) ?? 99),
);
for (const { regionId, filename } of sortedDongAssets) {
  const geo = JSON.parse(await readFile(new URL(`dongs/${filename}`, dataDir)));
  for (const f of geo.features) {
    const p = f.properties;
    const areaCode = p.code.slice(0, 5);
    dongs.push([regionId, p.code, areaCode, p.name, p.fullName, geometryBbox(f.geometry)]);
  }
}

assert.ok(regions.length >= 16, "regions populated");
assert.ok(areas.length > 200, "areas populated");
assert.ok(dongs.length > 3000, "dongs populated");

const payload = JSON.stringify({ version, regions, areas, dongs }) + "\n";
const outUrl = new URL(`place-search-index-${version}.json`, dataDir);
await writeFile(outUrl, payload);
console.log(
  `Built place-search-index-${version}.json: ${regions.length} regions, ${areas.length} areas, ${dongs.length} dongs (${(Buffer.byteLength(payload) / 1024).toFixed(1)} KB)`,
);
