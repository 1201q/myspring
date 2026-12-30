#!/usr/bin/env node
/**
 * Prepares a release-ready J-2 report directory for R2 upload:
 *   - Excludes internal `manifest.json`
 *   - Strips unused `transport.stations` and `summaries[*].address` fields
 *   - Validates every output file against the runtime RegionalAsset / benchmarks contract
 *
 * Usage:
 *   node scripts/prepare-report-r2.mjs
 *   node scripts/prepare-report-r2.mjs --release=2026-12-09
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

const args = process.argv.slice(2);
const release = args.find((a) => a.startsWith("--release="))?.slice("--release=".length) || "2026-12-09";
const srcDir = path.resolve(
  REPO_ROOT,
  args.find((a) => a.startsWith("--from="))?.slice("--from=".length) || `build/j2-preview/${release}`,
);
const outDir = path.resolve(
  REPO_ROOT,
  args.find((a) => a.startsWith("--to="))?.slice("--to=".length) || `build/j2-release/${release}`,
);

if (!fs.existsSync(srcDir)) {
  console.error(`Source directory not found: ${srcDir}`);
  process.exit(1);
}

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

let files = 0;
let beforeBytes = 0;
let afterBytes = 0;
let strippedStations = 0;
let strippedAddress = 0;
let seoulBefore = 0;
let seoulAfter = 0;

function walk(dir, relPrefix = "") {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      fs.mkdirSync(path.join(outDir, rel), { recursive: true });
      walk(full, rel);
      continue;
    }
    if (!entry.isFile() || !entry.name.endsWith(".json")) continue;
    if (rel === "manifest.json") continue;

    const raw = fs.readFileSync(full);
    beforeBytes += raw.length;
    const target = path.join(outDir, rel);

    if (rel === "benchmarks.json") {
      const parsed = JSON.parse(raw.toString("utf8"));
      if (!parsed.regions || Object.keys(parsed.regions).length !== 16) {
        throw new Error(`Invalid benchmarks.json: expected 16 regions`);
      }
      fs.writeFileSync(target, raw);
      afterBytes += raw.length;
      files++;
      continue;
    }

    const doc = JSON.parse(raw.toString("utf8"));
    if (doc.transport && Object.hasOwn(doc.transport, "stations")) {
      delete doc.transport.stations;
      strippedStations++;
    }
    if (doc.summaries && typeof doc.summaries === "object") {
      for (const summary of Object.values(doc.summaries)) {
        if (summary && typeof summary === "object" && Object.hasOwn(summary, "address")) {
          delete summary.address;
          strippedAddress++;
        }
      }
    }
    if (!doc.summaries?.[""] || doc.transport?.months?.length !== 12 || doc.transport?.daily?.length !== 12) {
      throw new Error(`Invalid report asset after trim: ${rel}`);
    }

    const outBuf = Buffer.from(JSON.stringify(doc), "utf8");
    fs.writeFileSync(target, outBuf);
    afterBytes += outBuf.length;
    files++;
    if (rel === "seoul/region-seoul.json") {
      seoulBefore = raw.length;
      seoulAfter = outBuf.length;
    }
  }
}

walk(srcDir);

const savedMb = ((beforeBytes - afterBytes) / 1024 / 1024).toFixed(2);
console.log(
  `[Prepared] ${files} files -> ${path.relative(REPO_ROOT, outDir)}\n` +
    `  total: ${(beforeBytes / 1024 / 1024).toFixed(2)} MB -> ${(afterBytes / 1024 / 1024).toFixed(2)} MB (-${savedMb} MB)\n` +
    `  stripped: transport.stations=${strippedStations} files, summaries[*].address=${strippedAddress} entries\n` +
    (seoulBefore
      ? `  region-seoul.json: ${(seoulBefore / 1024).toFixed(1)} KB -> ${(seoulAfter / 1024).toFixed(1)} KB\n`
      : ""),
);
