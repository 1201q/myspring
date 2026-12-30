import test from "node:test";
import assert from "node:assert/strict";
import { buildScopeReport } from "../dongReport.ts";
import { fixture, cityFixture } from "./fixtures.mjs";
import { snapshotSummary, comparisonScope, competitionRank } from "./reportContract.ts";
import { buildPreviewFlow } from "./reportModel.ts";

for (const [level, areaCode, dongCode, active, open, close, s3, c3, months, count, pop] of [
  ["region", null, null, 239557, 20138, 21150, 83126, 124253, 34177245, 239548, 9267084],
  ["area", "11110", null, 10230, 714, 518, 2658, 3475, 1824219, 10230, 135392],
  ["dong", "11110", "1111060000", 317, 32, 33, 99, 134, 48653, 317, 3496],
]) {
  test("J-2 snapshot and eligible ratios " + level, () => {
    const report = buildScopeReport({ ...fixture(), areaCode, dongCode });
    assert.equal(report.scopeLevel, level);
    assert.deepEqual(snapshotSummary(report), {
      asOf: "2026-12-09",
      windowMonths: 12,
      populationMonth: "2026-11",
      scopeId: "",
      active,
      open12m: open,
      close12m: close,
      net12m: open - close,
      denominators: { active, tenure: count, survival3: c3, population: pop },
      comparable: {
        turnover: ((open + close) / active) * 100,
        tenure: months / count / 12,
        survival3: (s3 / c3) * 100,
        density: (active / pop) * 1000,
        netRate: ((open - close) / active) * 100,
      },
    });
  });
}

test("J-2 peer and age references follow administrative level", () => {
  const area = { code: "11110", kind: "sgg", parent: null };
  assert.deepEqual(comparisonScope("region", "seoul", null), {
    base: "national",
    peers: "regions",
    ageBase: "national",
  });
  assert.deepEqual(comparisonScope("area", "seoul", area), {
    base: "seoul",
    peers: "topAreas",
    ageBase: "seoul",
  });
  assert.deepEqual(comparisonScope("dong", "seoul", area), {
    base: "seoul",
    peers: "dongs",
    ageBase: "11110",
  });
  const [city, gu] = cityFixture().sigunguData.features.map((f) => f.properties);
  assert.deepEqual(comparisonScope("area", "gyeonggi", city), {
    base: "gyeonggi",
    peers: "topAreas",
    ageBase: "gyeonggi",
  });
  assert.deepEqual(comparisonScope("area", "gyeonggi", gu), {
    base: "41110",
    peers: "gu",
    ageBase: "41110",
  });
  assert.equal(comparisonScope("area", "gyeonggi", { ...gu, parent: null }), null);
});

test("empty category has no ratios or rank, and missing population stays missing", () => {
  const report = buildScopeReport({ ...fixture(), population: null, categoryId: "cafe_dessert" });
  const data = snapshotSummary(report);
  assert.equal(data.scopeId, "cafe_dessert");
  assert.equal(data.active, 0);
  assert.equal(data.populationMonth, null);
  assert.deepEqual(data.comparable, {
    turnover: null,
    tenure: null,
    survival3: null,
    density: null,
    netRate: null,
  });
});

test("rank uses unrounded values, shared places and valid peers only", () => {
  const peers = new Map([
    ["a", 12],
    ["b", 12],
    ["c", 12.001],
    ["d", null],
    ["e", 0],
  ]);
  assert.deepEqual(competitionRank("a", peers), { at: 2, of: 4 });
  assert.deepEqual(competitionRank("e", peers), { at: 4, of: 4 });
  assert.equal(competitionRank("d", peers), null);
  assert.equal(
    competitionRank(
      "a",
      new Map([
        ["a", 0],
        ["d", null],
      ]),
    ),
    null,
  );
});

test("buildPreviewFlow drops stale region datasets and suppresses detail/annual while scope is pending", () => {
  const input = { ...fixture(), areaCode: "11110", dongCode: "1111060000" };
  const detail = { months: [[3, 1]] };
  const annualFlow = { years: [{ year: 2024, open: 10, close: 5 }], partial: null, maxValue: 10 };
  const base = {
    input,
    datasetRegionId: "seoul",
    tier: "full",
    currentMonth: 442,
    includeTemporary: false,
    detail,
    annualFlow,
    areaPending: false,
    historyPending: false,
    upgrading: false,
    dongError: "",
    datasetError: "",
    requestHistory: () => {},
  };

  assert.equal(buildPreviewFlow({ ...base, datasetRegionId: "busan" }), null);

  const pendingArea = buildPreviewFlow({ ...base, areaPending: true });
  assert.equal(pendingArea.pending, true);
  assert.equal(pendingArea.detail, null);
  assert.equal(pendingArea.annualFlow, null);

  const recent = buildPreviewFlow({ ...base, tier: "recent" });
  assert.equal(recent.full, false);
  assert.deepEqual(recent.detail, detail);
  assert.equal(recent.annualFlow, null);

  const ready = buildPreviewFlow(base);
  assert.equal(ready.pending, false);
  assert.deepEqual(ready.detail, detail);
  assert.deepEqual(ready.annualFlow, annualFlow);
});
