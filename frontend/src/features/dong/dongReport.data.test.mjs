import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { buildDongReport, buildScopeReport } from "./dongReport.ts";
import { cityFixture } from "./report/fixtures.mjs";

test("J-2 city pools its own gu once and excludes outside siblings", () => {
  const input = cityFixture();
  const city = buildScopeReport({ ...input, areaCode: "41110" });
  const gu = buildScopeReport({ ...input, areaCode: "41111" });
  assert.equal(city.region.active, 100);
  assert.equal(city.summary.active, 30);
  assert.deepEqual(city.childAreas.map(row => row.code).sort(), ["41111", "41113"]);
  assert.equal(gu.summary.active, 10);
  assert.equal(gu.parentLabel, "수원시");
});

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

  // Percentiles & district rank bars
  assert.ok(report.districtActiveBars.length > 5);
  assert.equal(report.districtIsRegion, false);
  assert.ok(
    report.percentiles.density.me !== null &&
      report.percentiles.density.me >= 0 &&
      report.percentiles.density.me <= 100,
  );
  assert.ok(
    report.percentiles.turnover.me !== null &&
      report.percentiles.turnover.me >= 0 &&
      report.percentiles.turnover.me <= 100,
  );

  // Demographics match (including region reference shares & yearly series)
  assert.ok(report.demographics);
  assert.ok(report.demographics.population > 1000);
  assert.ok(report.demographics.regionSingleShare !== null);
  assert.ok(report.demographics.regionYoungShare !== null);
  assert.equal(report.demographics.regionAgeShares?.length, 11);
  assert.equal(report.demographics.regionHouseholdSizeShares?.length, 5);
  assert.ok(report.demographics.yearlySeries.length >= 2);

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

test("buildScopeReport supports region (광역) and area (기초) scopes with child rankings", async () => {
  const [boundaries, sigunguData, metrics, population] = await Promise.all([
    readFile(new URL("../../../public/data/dongs/seoul-20261001.geojson", import.meta.url), "utf8").then(
      JSON.parse,
    ),
    readFile(new URL("../../../public/data/sigungu/seoul-20261001.geojson", import.meta.url), "utf8").then(
      JSON.parse,
    ),
    readFile(new URL("../../../public/data/permit-metrics/seoul.json", import.meta.url), "utf8").then(
      JSON.parse,
    ),
    readFile(new URL("../../../public/data/population/seoul.json", import.meta.url), "utf8").then(
      JSON.parse,
    ),
  ]);

  const seoulReport = buildScopeReport({
    regionId: "seoul",
    regionName: "서울",
    areaCode: null,
    dongCode: null,
    boundaries,
    sigunguData,
    metrics,
    population,
  });
  assert.ok(seoulReport);
  assert.equal(seoulReport.scopeLevel, "region");
  assert.equal(seoulReport.parentLabel, null);
  assert.equal(seoulReport.percentiles, null);
  assert.equal(seoulReport.childAreas.length, 25);
  assert.equal(seoulReport.childDongs.length, boundaries.features.length);
  assert.ok(seoulReport.demographics && seoulReport.demographics.population > 8_000_000);

  const seongdong = sigunguData.features.find((f) => f.properties.name === "성동구");
  assert.ok(seongdong);
  const areaReport = buildScopeReport({
    regionId: "seoul",
    regionName: "서울",
    areaCode: seongdong.properties.code,
    dongCode: null,
    boundaries,
    sigunguData,
    metrics,
    population,
  });
  assert.ok(areaReport);
  assert.equal(areaReport.scopeLevel, "area");
  assert.equal(areaReport.name, "성동구");
  assert.equal(areaReport.parentLabel, "서울");
  assert.ok(areaReport.percentiles && areaReport.percentiles.density.me !== null);
  assert.ok(areaReport.childDongs.length === 17);
  assert.ok(areaReport.rankBarCaption && areaReport.rankBarCaption.of === 25);
});
