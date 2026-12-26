#!/usr/bin/env node
/**
 * Builds lightweight `frontend/public/data/population/{regionId}-summary.json` snapshots
 * from full 227-month `population/{regionId}.json` files for Step 4 (2-tier loading).
 *
 * Each summary contains:
 *  - Full `cur` (latest month) and `prev` (previous month) `PopulationRow` objects
 *  - `sampleIndices` (latest month of each calendar year + recent 6 months) and per-dong `pops`
 *  - Optional `extra` `[monthIdx, population]` pairs for rare dongs whose last non-null month in a year
 *    preceded that year's final month (preserving 100% parity with full yearlySeries).
 *
 * Existing `{regionId}.json` and `source.json` files are left completely untouched.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const POP_DIR = path.resolve(__dirname, "..", "frontend", "public", "data", "population");
const RECENT_MONTHS = 6;

function buildSummary(dataset) {
  const { version, regionId, boundaryVersion, months, rows } = dataset;
  const nM = months.length;
  const yearLastIdx = new Map();
  for (let i = 0; i < nM; i++) {
    yearLastIdx.set(Number(months[i].slice(0, 4)), i);
  }

  const sampleSet = new Set(yearLastIdx.values());
  for (let i = Math.max(0, nM - RECENT_MONTHS); i < nM; i++) {
    sampleSet.add(i);
  }
  const sampleIndices = [...sampleSet].sort((a, b) => a - b);

  const summaryRows = {};
  let extraCount = 0;

  for (const [code, arr] of Object.entries(rows)) {
    const cur = nM >= 1 ? (arr[nM - 1] ?? null) : null;
    const prev = nM >= 2 ? (arr[nM - 2] ?? null) : null;
    const pops = sampleIndices.map((idx) => {
      const r = arr[idx];
      return r ? r.population : null;
    });

    // Check if any calendar year's last positive observation for this dong occurred before yearLastIdx
    const lastObsByYear = new Map();
    for (let i = 0; i < nM; i++) {
      const r = arr[i];
      if (r && r.population > 0) {
        lastObsByYear.set(Number(months[i].slice(0, 4)), [i, r.population]);
      }
    }
    const extra = [];
    for (const [year, [obsIdx, obsPop]] of lastObsByYear) {
      const yLast = yearLastIdx.get(year);
      if (obsIdx !== yLast && !sampleSet.has(obsIdx)) {
        extra.push([obsIdx, obsPop]);
        extraCount++;
      }
    }

    const entry = { cur, prev, pops };
    if (extra.length > 0) entry.extra = extra;
    summaryRows[code] = entry;
  }

  return {
    summary: {
      version,
      regionId,
      boundaryVersion,
      months,
      sampleIndices,
      rows: summaryRows,
    },
    extraCount,
  };
}

const files = fs
  .readdirSync(POP_DIR)
  .filter((f) => f.endsWith(".json") && f !== "source.json" && !f.endsWith("-summary.json"))
  .sort();

let totalFull = 0;
let totalSummary = 0;
let totalExtra = 0;

for (const file of files) {
  const fullPath = path.join(POP_DIR, file);
  const raw = fs.readFileSync(fullPath, "utf8");
  const dataset = JSON.parse(raw);
  const { summary, extraCount } = buildSummary(dataset);
  const outName = file.replace(/\.json$/, "-summary.json");
  const outPath = path.join(POP_DIR, outName);
  const outStr = JSON.stringify(summary);
  fs.writeFileSync(outPath, outStr);

  totalFull += raw.length;
  totalSummary += outStr.length;
  totalExtra += extraCount;
  const pct = ((1 - outStr.length / raw.length) * 100).toFixed(1);
  console.log(
    `  ${dataset.regionId.padEnd(15)} ${(raw.length / 1024 / 1024).toFixed(2).padStart(6)} MB -> ${(outStr.length / 1024).toFixed(1).padStart(6)} KB (-${pct}%, extra=${extraCount})`,
  );
}

console.log(
  `\nBuilt ${files.length} summaries: ${(totalFull / 1024 / 1024).toFixed(2)} MB -> ${(totalSummary / 1024 / 1024).toFixed(2)} MB (-${((1 - totalSummary / totalFull) * 100).toFixed(1)}%, extraPairs=${totalExtra})`,
);
