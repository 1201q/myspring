#!/usr/bin/env node
/**
 * Verifies Stage 6 packaged J-2 report assets (`build/j2-preview/<asOf>`) against
 * published static datasets and legacy `buildScopeReport` outputs.
 *
 * Usage:
 *   node scripts/verify-report-data.mjs [previewDir]
 */

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { buildScopeReport } from "../frontend/src/features/dong/dongReport.ts";
import { buildReportModel } from "../frontend/src/features/dong/report/reportModel.ts";
import { childStats } from "../frontend/src/features/dong/report/chapterData.ts";
import { validAsset } from "../frontend/src/features/dong/report/reportAssets.ts";

const REPO_ROOT = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const DATA_ROOT = path.join(REPO_ROOT, "frontend/public/data");
const readJson = (filePath) => JSON.parse(fs.readFileSync(filePath, "utf8"));

const sourceMeta = readJson(path.join(DATA_ROOT, "permit-metrics/source.json"));
const previewDir = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(REPO_ROOT, "build/j2-preview", sourceMeta.sourceAsOf);

if (!fs.existsSync(previewDir)) {
  console.error(`Preview directory not found: ${previewDir}`);
  console.error("Run `gradlew exportReportHistory` and `node scripts/build-report-data.mjs` first.");
  process.exit(1);
}

const manifestPath = path.join(previewDir, "manifest.json");
assert.ok(fs.existsSync(manifestPath), `Missing manifest: ${manifestPath}`);
const manifest = readJson(manifestPath);
assert.equal(manifest.schemaVersion, 1);
assert.equal(manifest.asOf, sourceMeta.sourceAsOf);
assert.equal(manifest.rulesVersion, sourceMeta.rulesVersion);
assert.equal(manifest.boundaryVersion, sourceMeta.boundaryVersion);

const nationalPath = path.join(previewDir, "benchmarks.json");
const national = readJson(nationalPath);
const regionsGeo = readJson(path.join(DATA_ROOT, `regions-${sourceMeta.boundaryVersion}.geojson`));

let checkedScopes = 0;
let checkedFiles = 0;
let totalBytes = 0;
let stationPayloadBytes = 0;
let addressPayloadBytes = 0;
let maxFile = { file: "", bytes: 0 };
let maxRegionGzip = { file: "", bytes: 0 };

function verifyManifestEntry(relPath) {
  const entry = manifest.files[relPath];
  assert.ok(entry, `Missing manifest entry for ${relPath}`);
  const raw = fs.readFileSync(path.join(previewDir, relPath));
  assert.equal(raw.byteLength, entry.bytes, `Byte size mismatch for ${relPath}`);
  const sha = createHash("sha256").update(raw).digest("hex");
  assert.equal(sha, entry.sha256, `SHA-256 mismatch for ${relPath}`);
  checkedFiles++;
  totalBytes += raw.byteLength;
  if (raw.byteLength > maxFile.bytes) maxFile = { file: relPath, bytes: raw.byteLength };
  return raw;
}

verifyManifestEntry("benchmarks.json");

for (const rf of regionsGeo.features) {
  const regionId = rf.properties.id;
  const regionName = rf.properties.name;
  const metrics = readJson(path.join(DATA_ROOT, "permit-metrics", `${regionId}.json`));
  const population = readJson(path.join(DATA_ROOT, "population", `${regionId}.json`));
  const boundaries = readJson(
    path.join(DATA_ROOT, "dongs", `${regionId}-${sourceMeta.boundaryVersion}.geojson`),
  );
  const sigunguData = readJson(
    path.join(DATA_ROOT, "sigungu", `${regionId}-${sourceMeta.boundaryVersion}.geojson`),
  );

  const regionInput = {
    regionId,
    regionName,
    areaCode: null,
    dongCode: null,
    boundaries,
    sigunguData,
    metrics,
    population,
    categoryId: "",
  };
  assert.ok(validAsset(national, regionInput, true), `benchmarks.json invalid for ${regionId}`);

  const scopes = [
    { level: "region", areaCode: null, dongCode: null, code: regionId },
    ...sigunguData.features.map((f) => ({
      level: "area",
      areaCode: f.properties.code,
      dongCode: null,
      code: f.properties.code,
    })),
    ...boundaries.features.map((f) => ({
      level: "dong",
      areaCode: f.properties.code.slice(0, 5),
      dongCode: f.properties.code,
      code: f.properties.code,
    })),
  ];

  const neighborMap = new Map();

  for (const sc of scopes) {
    checkedScopes++;
    const input = {
      regionId,
      regionName,
      areaCode: sc.areaCode,
      dongCode: sc.dongCode,
      boundaries,
      sigunguData,
      metrics,
      population,
      categoryId: "",
    };
    const legacy = buildScopeReport(input);
    const model = buildReportModel(input, legacy, sc.level === "region" ? national : undefined);
    assert.equal(model.status, "ready", `Model not ready: ${regionId}/${sc.code}`);

    // Legacy vs J-2 exact snapshot parity.
    assert.equal(model.snapshot.active, legacy.summary.active, `active mismatch: ${sc.code}`);
    assert.equal(model.snapshot.open12m, legacy.summary.open12m, `open12m mismatch: ${sc.code}`);
    assert.equal(model.snapshot.close12m, legacy.summary.close12m, `close12m mismatch: ${sc.code}`);
    assert.equal(model.snapshot.denominators.population, legacy.population, `pop mismatch: ${sc.code}`);
    assert.equal(model.snapshot.denominators.survival3, legacy.summary.c3, `c3 mismatch: ${sc.code}`);

    // Child active totals must equal parent without double-counting general gu.
    if (model.comparison.children.length > 0) {
      const cs = childStats(model);
      const childSum = cs.rows.reduce((sum, r) => sum + r.active, 0);
      assert.equal(childSum, model.snapshot.active, `child sum mismatch: ${sc.code}`);
      assert.equal(cs.up + cs.down + cs.flat, cs.rows.length, `child partition mismatch: ${sc.code}`);
    }

    // Asset file integrity + schema + domain invariants.
    const relPath = `${regionId}/${sc.level}-${sc.code}.json`;
    const raw = verifyManifestEntry(relPath);
    if (sc.level === "region") {
      const gz = gzipSync(raw).byteLength;
      if (gz > maxRegionGzip.bytes) maxRegionGzip = { file: relPath, bytes: gz };
    }
    const asset = JSON.parse(raw.toString("utf8"));
    assert.ok(validAsset(asset, input, false), `Invalid asset: ${relPath}`);

    if (asset.transport?.stations) {
      stationPayloadBytes += Buffer.byteLength(JSON.stringify(asset.transport.stations));
    }
    for (const [catKey, h] of Object.entries(asset.summaries)) {
      for (let i = 1; i < h.cohort.length; i++) {
        assert.ok(
          h.cohort[i] <= h.cohort[i - 1],
          `Non-monotonic cohort at ${relPath}:${catKey}`,
        );
      }
      const opSum = h.operating.bins.reduce((a, b) => a + b, 0);
      assert.ok(opSum <= h.active, `Operating tenure bins > active at ${relPath}:${catKey}`);
      if (h.address) {
        addressPayloadBytes += Buffer.byteLength(JSON.stringify(h.address));
      }
    }
    neighborMap.set(`${sc.level}:${sc.code}`, asset.neighbors);
  }

  for (const [key, list] of neighborMap) {
    const [lvl, code] = key.split(":");
    for (const nb of list) {
      const reverse = neighborMap.get(`${lvl}:${nb}`);
      assert.ok(reverse?.includes(code), `Asymmetric neighbor in ${regionId}: ${key} -> ${nb}`);
    }
  }
}

assert.equal(checkedFiles, Object.keys(manifest.files).length, "Manifest contains unverified files");
const rootHash = createHash("sha256").update(JSON.stringify(manifest.files)).digest("hex");
assert.equal(rootHash, manifest.rootHash, "Manifest rootHash mismatch");

console.log(
  JSON.stringify(
    {
      status: "ok",
      previewDir,
      asOf: manifest.asOf,
      checkedScopes,
      checkedFiles,
      totalMB: +(totalBytes / 1048576).toFixed(2),
      unusedStationsMB: +(stationPayloadBytes / 1048576).toFixed(2),
      unusedAddressMB: +(addressPayloadBytes / 1048576).toFixed(2),
      maxFile,
      maxRegionGzip,
    },
    null,
    2,
  ),
);
