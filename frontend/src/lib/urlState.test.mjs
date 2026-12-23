import assert from "node:assert/strict";
import test from "node:test";
import {
  buildUrlSearch,
  formatMonthParam,
  parseMonthParam,
  parseUrlState,
} from "./urlState.ts";

test("parseUrlState returns clean defaults on empty query", () => {
  assert.deepEqual(parseUrlState(""), {
    regionId: "seoul",
    areaCode: null,
    category: "",
    monthIndex: null,
    unit: 1,
    dongMetric: "net",
    fillLayer: null,
    includeTemporary: false,
    reportDongCode: null,
  });
});

test("parseUrlState and buildUrlSearch round-trip full report share link", () => {
  const monthIndex = parseMonthParam("2026-10");
  assert.equal(monthIndex, (2026 - 1990) * 12 + 9);
  assert.equal(formatMonthParam(monthIndex), "2026-10");

  const search = buildUrlSearch({
    regionId: "busan",
    areaCode: "26350",
    category: "cafe_dessert",
    monthIndex,
    unit: 12,
    dongMetric: "survival3",
    fillLayer: "dong",
    includeTemporary: true,
    reportDongCode: "2635052000",
  });
  assert.equal(
    search,
    "?region=busan&area=26350&cat=cafe_dessert&m=2026-10&unit=12&fill=dong&metric=survival3&temp=1&report=2635052000",
  );
  assert.deepEqual(parseUrlState(search), {
    regionId: "busan",
    areaCode: "26350",
    category: "cafe_dessert",
    monthIndex,
    unit: 12,
    dongMetric: "survival3",
    fillLayer: "dong",
    includeTemporary: true,
    reportDongCode: "2635052000",
  });
});

test("parseUrlState rejects invalid params and enables dong fill when report is present", () => {
  const parsed = parseUrlState(
    "?region=mars&area=bad&cat=unknown&m=2026-13&unit=99&metric=bogus&fill=invalid&report=1120065000",
  );
  assert.equal(parsed.regionId, "seoul");
  assert.equal(parsed.areaCode, null);
  assert.equal(parsed.category, "");
  assert.equal(parsed.monthIndex, null);
  assert.equal(parsed.unit, 1);
  assert.equal(parsed.dongMetric, "net");
  assert.equal(parsed.fillLayer, "dong");
  assert.equal(parsed.reportDongCode, "1120065000");
});
