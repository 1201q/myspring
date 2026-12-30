import { test } from "node:test";
import assert from "node:assert/strict";
import { assetPath, validAsset } from "./reportAssets.ts";
import { resolveDataUrl } from "../../../lib/dataUrl.ts";
import { fixture } from "./fixtures.mjs";
const i = fixture();
i.metrics.rulesVersion = "v1";
i.metrics.boundaryVersion = "20261001";
const header = {
  schemaVersion: 1,
  asOf: i.metrics.sourceAsOf,
  boundaryVersion: "20261001",
  rulesVersion: "v1",
};
const tenure = { median: 6, bins: [12, 0, 0, 0, 0, 0] };
const h = {
  stock: Array(121).fill(0),
  cohort: [21, 20, 19, 18, 18, 15],
  operating: tenure,
  closed: tenure,
};
const asset = {
  ...header,
  regionId: "seoul",
  scopeLevel: "region",
  scopeCode: "seoul",
  months: Array(121).fill("2026-01"),
  summaries: { "": h },
  transport: { months: Array(12).fill("2026-01"), daily: Array(12).fill(0) },
  neighbors: [],
  places: Array(4).fill({ items: [] }),
};
test("report assets reject stale geography and incompatible release", () => {
  assert.ok(validAsset(asset, i, false));
  assert.ok(!validAsset({ ...asset, rulesVersion: "old" }, i, false));
  assert.ok(!validAsset(asset, { ...i, areaCode: "11110" }, false));
  assert.equal(
    assetPath({ ...i, dongCode: "1111060000" }, false),
    "/data/report/2026-12-09/seoul/dong-1111060000.json",
  );
  assert.equal(
    resolveDataUrl(assetPath(i, true), "https://data.dongne.town"),
    "https://data.dongne.town/data/report/2026-12-09/benchmarks.json",
  );
  assert.ok(!validAsset(asset, i, true));
});
test("report assets reject truncated series and increasing survival", () => {
  for (const change of [
    { stock: [0] },
    { cohort: [100, 20, 21, 0, 0, 0] },
    { closed: { bins: [], median: null } },
  ]) {
    assert.equal(validAsset({ ...asset, summaries: { "": { ...h, ...change } } }, i, false), false);
  }
});
