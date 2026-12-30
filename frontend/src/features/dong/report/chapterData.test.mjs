import { test } from "node:test";
import assert from "node:assert/strict";
import { buildScopeReport } from "../dongReport.ts";
import { buildReportModel, reportPlayback } from "./reportModel.ts";
import { childStats, industryStats, survivalRows } from "./chapterData.ts";
import { fixture, cityFixture } from "./fixtures.mjs";

function ready(input) {
  const model = buildReportModel(input, buildScopeReport(input));
  assert.equal(model.status, "ready");
  return model;
}
test("top three share uses all assigned stores and sign buckets partition the children", () => {
  const input = fixture(
    [40, 10, 30, 20].map((n, i) => [
      "11110" + String(i).padStart(5, "0"),
      "종로구 동" + i,
      [n, i, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      500,
    ]),
    [["11110", "종로구"]],
  );
  const stats = childStats(ready({ ...input, areaCode: "11110" }));
  assert.deepEqual(
    stats.rows.map((r) => r.active),
    [40, 30, 20, 10],
  );
  assert.deepEqual(
    [stats.top, stats.concentration, stats.up, stats.down, stats.flat],
    [90, 90, 2, 1, 1],
  );
  assert.equal(childStats(ready(cityFixture())).concentration, null);
  const empty = childStats(ready({ ...input, areaCode: "11110", categoryId: "cafe_dessert" }));
  assert.equal(empty.concentration, null);
  assert.equal(empty.rows[0].share, null);
});
test("category selection leaves the mix and pooled reference unchanged", () => {
  const i = cityFixture();
  i.metrics.leaves.push({
    code: 1,
    id: "rest_cafes_coffee",
    name: "커피·카페",
    categoryId: "rest_cafes",
  });
  i.metrics.dongs["4111156000"][1] = [30, 4, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const area = { ...i, areaCode: "41111" };
  const model = ready(area),
    filtered = ready({ ...area, categoryId: "cafe_dessert" });
  assert.equal(model.snapshot.active, 40);
  assert.equal(filtered.snapshot.active, 30);
  const mix = industryStats(model);
  assert.deepEqual(industryStats(filtered), mix);
  assert.equal(mix.strongest.id, "cafe_dessert");
  assert.equal(mix.strongest.reference, 50);
  assert.equal(mix.strongest.share, 75);
  assert.equal(mix.strongest.ratio, 1.5);
  assert.equal(mix.rows.find((r) => r.active === 0).ratio, null);
  assert.equal(industryStats(ready(i)).strongest, undefined);
  for (const override of [{ active: 9 }, { excludeFromRank: true }]) {
    const row = { ...mix.strongest, ...override };
    assert.equal(industryStats({ ...model, report: { categories: [row] } }).rows[0].ratio, null);
  }
});
test("each survival period applies its own threshold to both series", () => {
  const s = {
    c1: 9,
    s1: 9,
    survival1: 100,
    c3: 10,
    s3: 0,
    survival3: 0,
    c5: 20,
    s5: 10,
    survival5: 50,
  };
  const rows = survivalRows(s, { ...s, c1: 10, s1: 10, c5: 0, s5: 0, survival5: null });
  assert.deepEqual(
    rows.map((r) => [r.year, r.value, r.reference]),
    [
      [1, null, 100],
      [3, 0, 0],
      [5, 50, null],
    ],
  );
});
test("playback keeps missing detail distinct from zero months and ignores older months", () => {
  const m = ready(fixture());
  const flow = {
    key: m.key,
    currentMonth: 400,
    includeTemporary: true,
    annualFlow: null,
    detail: null,
  };
  assert.equal(reportPlayback(m, 400, true, flow).monthly, null);
  flow.detail = { months: [[100, 20], ...Array.from({ length: 12 }, () => [0, 0])] };
  const monthly = reportPlayback(m, 400, true, flow).monthly;
  assert.deepEqual(
    [monthly.open, monthly.close, monthly.from, monthly.months.length],
    [0, 0, 389, 12],
  );
});
