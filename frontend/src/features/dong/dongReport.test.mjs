import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { buildDongReport } from "./dongReport.ts";

test("buildDongReport computes pooled district/region benchmarks, 25 categories, and demographics on real Seoul data", async () => {
  const [boundaries, metrics, population] = await Promise.all([
    readFile(new URL("../../../public/data/dongs/seoul-20261001.geojson", import.meta.url), "utf8").then(
      JSON.parse,
    ),
    readFile(new URL("../../../public/data/permit-metrics/seoul.json", import.meta.url), "utf8").then(
      JSON.parse,
    ),
    readFile(new URL("../../../public/data/population/seoul.json", import.meta.url), "utf8").then(
      JSON.parse,
    ),
  ]);

  const seongsu = boundaries.features.find((f) => f.properties.fullName.includes("성수1가1동"));
  assert.ok(seongsu, "성수1가1동 feature should exist in seoul boundaries");

  const report = buildDongReport({
    dongCode: seongsu.properties.code,
    regionName: "서울",
    boundaries,
    metrics,
    population,
  });

  assert.ok(report);
  assert.equal(report.name, "성수1가1동");
  assert.equal(report.scopeLabel, "전체 업종");
  assert.ok(report.summary.active > 100);
  assert.ok(report.district.active >= report.summary.active);
  assert.ok(report.region.active >= report.district.active);
  assert.ok(report.ranks.activeInDistrict && report.ranks.activeInDistrict.at >= 1);
  assert.ok(report.ranks.activeInRegion && report.ranks.activeInRegion.at >= 1);

  // All 25 display categories present and shares sum cleanly to ~100%
  assert.equal(report.categories.length, 25);
  const shareSum = report.categories.reduce((acc, row) => acc + row.share, 0);
  assert.ok(Math.abs(shareSum - 100) < 0.01, `shares should sum to 100%, got ${shareSum}`);

  // Demographics match
  assert.ok(report.demographics);
  assert.ok(report.demographics.population > 1000);
  assert.ok(report.demographics.regionSingleShare !== null);
  assert.ok(report.demographics.regionYoungShare !== null);

  // Scoped report (cafe_dessert) narrows summary & benchmarks cleanly
  const cafeReport = buildDongReport({
    dongCode: seongsu.properties.code,
    regionName: "서울",
    boundaries,
    metrics,
    population,
    categoryId: "cafe_dessert",
  });
  assert.ok(cafeReport);
  assert.equal(cafeReport.scopeId, "cafe_dessert");
  assert.equal(cafeReport.scopeLabel, "카페·디저트");
  assert.ok(cafeReport.summary.active < report.summary.active);
  assert.ok(cafeReport.summary.active > 0);
});
