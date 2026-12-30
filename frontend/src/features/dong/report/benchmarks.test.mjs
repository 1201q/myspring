import assert from "node:assert/strict";
import test from "node:test";
import { buildScopeReport } from "../dongReport.ts";
import { buildReportModel, reportPlayback } from "./reportModel.ts";
import { fixture, cityFixture } from "./fixtures.mjs";

function ready(i, national) {
  const model = buildReportModel(i, buildScopeReport(i), national);
  assert.equal(model.status, "ready");
  return model;
}
function sample(opens = [10, 8, 6, 4, 2, 0]) {
  const rows = opens.map((n, i) => [
    "11110" + String(i).padStart(5, "0"),
    "종로구 동" + i,
    [10, n, 0, 0, 0, 10, 5, 0, 0, 120, 10, 0],
    500,
  ]);
  return { ...fixture(rows, [["11110", "종로구"]]), areaCode: "11110", dongCode: rows[0][0] };
}
test("J-2 pooled baseline, deterministic selection, tie ranks and stable point codes", () => {
  const i = sample([8, 8, 10, 0, 0, 0]);
  const m = ready(i);
  assert.deepEqual(m, ready(i));
  const dist = m.comparison.distributions[0];
  assert.deepEqual(dist.rank, { at: 2, of: 6 });
  assert.equal(dist.points[1].code, i.dongCode);
  assert.equal(dist.baseline, (26 / 60) * 100);
  assert.equal(m.insight.metric, "turnover");
  assert.equal(m.insight.difference, 36.7);
  assert.equal(ready(sample([1, 1, 1, 1, 1])).insight.metric, null);
  assert.equal(ready(sample([1, 2])).insight.metric, null);
  assert.equal(ready({ ...i, dongCode: null }).comparison.distributions[0].rank, null);
  const empty = ready({ ...i, categoryId: "cafe_dessert" });
  assert.equal(empty.insight.metric, null);
  assert.equal(empty.comparison.distributions[0].validCount, 0);
});
test("J-2 parent cities and sibling gu are separate populations", () => {
  const i = cityFixture();
  const region = ready(i);
  assert.deepEqual(
    region.comparison.children.map((c) => c.code),
    ["41220", "41110"],
  );
  assert.equal(region.comparison.base, null);
  const city = ready({ ...i, areaCode: "41110" });
  assert.equal(city.comparison.peerCount, 2);
  assert.equal(city.comparison.base.summary.active, 100);
  const gu = ready({ ...i, areaCode: "41111" });
  assert.equal(gu.comparison.base.summary.active, 30);
  assert.equal(gu.comparison.peerCount, 2);
  assert.equal(gu.comparison.children.length, 1);
  const dong = ready({ ...i, areaCode: "41111", dongCode: "4111156000" });
  assert.equal(dong.comparison.peerCount, 3);
  assert.equal(dong.comparison.scope.ageBase, "41111");
});
test("J-2 stale selections and snapshot mismatches never render", () => {
  const i = sample(),
    r = buildScopeReport(i);
  for (const change of [
    { areaCode: null },
    { areaCode: "11111" },
    { regionId: "busan" },
    { dongCode: null },
    { categoryId: "cafe_dessert" },
    { metrics: { ...i.metrics, sourceAsOf: "2026-12-10" } },
    { population: { ...i.population, regionId: "busan" } },
    { sigunguData: null },
  ]) {
    assert.equal(buildReportModel({ ...i, ...change }, r).status, "loading");
  }
  const c = { ...cityFixture(), areaCode: "41113", dongCode: "4111156000" };
  assert.equal(buildReportModel(c, buildScopeReport(c)).status, "loading");
});
test("J-2 national totals require matching release and leaf mappings", () => {
  const i = { ...sample(), areaCode: null, dongCode: null };
  const national = {
    asOf: i.metrics.sourceAsOf,
    populationMonth: "2026-11",
    leafIds: { 0: i.metrics.leaves[0].id },
    regions: {
      seoul: {
        name: "서울",
        population: 3000,
        cells: { 0: [60, 30, 0, 0, 0, 60, 30, 0, 0, 720, 60, 0] },
      },
      other: {
        name: "기타",
        population: 1000,
        cells: { 0: [40, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
      },
    },
  };
  const m = ready(i, national);
  assert.equal(m.comparison.base.values.turnover, 30);
  assert.equal(m.comparison.base.values.density, 25);
  assert.equal(m.comparison.distributions[0].rank.at, 1);
  assert.equal(ready(i, { ...national, leafIds: {} }).comparison.base, null);
  assert.equal(ready(i, { ...national, asOf: "old" }).comparison.base, null);
});
test("J-2 playback accepts only matching cursor, temporary option and report key", () => {
  const m = ready(sample());
  const data = {
    key: m.key,
    currentMonth: 100,
    includeTemporary: false,
    detail: {
      months: [
        [1, 2],
        [3, 4],
      ],
    },
    annualFlow: null,
  };
  assert.deepEqual(reportPlayback(m, 100, false, data).monthly, {
    from: 99,
    months: data.detail.months,
    open: 4,
    close: 6,
  });
  assert.equal(reportPlayback(m, 99, false, data), null);
  assert.equal(reportPlayback(m, 100, true, data), null);
  assert.equal(reportPlayback(m, 100, false, { ...data, key: "other" }), null);
  assert.equal(m.snapshot.open12m, 10);
});
