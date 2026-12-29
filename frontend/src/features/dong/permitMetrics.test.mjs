import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import {
  aggregatePermitMetrics,
  dongLedgerColor,
  dongLedgerMapValue,
  dongLedgerScale,
  matchingLeafCodes,
  storeDensityPer1000,
  validPermitMetricsDataset,
} from "./permitMetrics.ts";
import {
  businessCategoryDisplay,
  businessLifecycle,
  businessLifecycleLabel,
} from "../../data/business.ts";
import { MAP_PALETTE } from "../../lib/theme.ts";

test("J-2 comparison cutoffs are inclusive and independent of raw rates", () => {
  for (const n of [9, 10]) {
    const s = aggregatePermitMetrics({ 0: [n, 1, 2, 0, 0, n, 0, 0, 0, 0, 0, 5] }, [0]);
    assert.equal(s.turnoverRate, (3 / n) * 100);
    assert.equal(s.survival3, 0);
    assert.equal(s.avgTenureYears, null);
    assert.equal(dongLedgerMapValue("turnover", s, 500), n === 10 ? 30 : null);
    assert.equal(dongLedgerMapValue("survival3", s, 500), n === 10 ? 0 : null);
    assert.equal(dongLedgerMapValue("density", s, 499), null);
    assert.equal(dongLedgerMapValue("density", s, 500), (n / 500) * 1000);
  }
});

const sampleLeaves = [
  {
    code: 0,
    id: "general_restaurants_korean",
    name: "한식·구이",
    categoryId: "general_restaurants",
    parentId: "general_restaurants",
  },
  {
    code: 1,
    id: "general_restaurants_snack",
    name: "분식·김밥",
    categoryId: "general_restaurants",
    parentId: "general_restaurants",
  },
  {
    code: 2,
    id: "rest_cafes_coffee",
    name: "커피·카페",
    categoryId: "rest_cafes",
    parentId: "rest_cafes",
  },
  { code: 3, id: "pharmacies", name: "약국", categoryId: "pharmacies" },
  { code: 4, id: "rest_cafes_dabang", name: "다방", categoryId: "rest_cafes", parentId: "rest_cafes" },
  { code: 5, id: "bakeries", name: "제과점영업", categoryId: "bakeries" },
];

test("leaf selection resolves all, display group, parent category, and specific sub-category cleanly", () => {
  assert.deepEqual(matchingLeafCodes(sampleLeaves, "", ""), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(matchingLeafCodes(sampleLeaves, "cafe_dessert"), [2, 4, 5]);
  assert.deepEqual(matchingLeafCodes(sampleLeaves, "general_restaurants", ""), [0, 1]);
  assert.deepEqual(
    matchingLeafCodes(sampleLeaves, "general_restaurants", "general_restaurants_snack"),
    [1],
  );
  assert.deepEqual(matchingLeafCodes(sampleLeaves, "pharmacies", ""), [3]);
});

test("aggregates raw numerators and denominators accurately across leaves without ratio averaging", () => {
  const dongCells = {
    // [active, open12m, close12m, c1, s1, c3, s3, c5, s5, tenureSumMonths, tenureCount, temp12m]
    "0": [80, 10, 6, 40, 32, 30, 18, 20, 10, 4800, 80, 7],
    "1": [20, 5, 4, 10, 8, 10, 2, 5, 0, 600, 20, 3],
  };
  const combined = aggregatePermitMetrics(dongCells, [0, 1]);
  assert.equal(combined.active, 100);
  assert.equal(combined.temp12m, 10);
  assert.equal(combined.open12m, 15);
  assert.equal(combined.close12m, 10);
  assert.equal(combined.turnoverRate, 25);
  assert.equal(combined.openRate, 15);
  assert.equal(combined.closeRate, 10);
  // Weighted 1y survival: (32+8)/(40+10) = 80%
  assert.equal(combined.survival1, 80);
  // Weighted 3y survival: (18+2)/(30+10) = 50%
  assert.equal(combined.survival3, 50);
  // Weighted 5y survival: (10+0)/(20+5) = 40%
  assert.equal(combined.survival5, 40);
  // Weighted avg tenure: (4800+600)/(80+20)/12 = 4.5 years
  assert.equal(combined.avgTenureYears, 4.5);
  assert.equal(storeDensityPer1000(combined.active, 10000), 10);
  assert.equal(storeDensityPer1000(combined.active, 0), null);
});

test("minimum sample cutoffs suppress noisy small-denominator dongs on the choropleth", () => {
  const small = aggregatePermitMetrics({ "0": [4, 2, 2, 5, 5, 4, 4, 3, 3, 48, 4] }, [0]);
  assert.equal(dongLedgerMapValue("active", small, 5000), 4);
  assert.equal(dongLedgerMapValue("density", small, 300), null);
  assert.equal(dongLedgerMapValue("density", small, 2000), 2);
  assert.equal(dongLedgerMapValue("turnover", small, 5000), null);
  assert.equal(dongLedgerMapValue("survival1", small, 5000), null);
  assert.equal(dongLedgerMapValue("survival3", small, 5000), null);
  assert.equal(dongLedgerMapValue("survival5", small, 5000), null);

  const scale = dongLedgerScale("active", [10, 20, 30, 40, 50, 60, 70, 80, 90, 1000]);
  assert.ok(scale <= 100, "p95 scale resists a single extreme outlier");
  assert.equal(dongLedgerScale("survival3", [20, 60]), 100);
  assert.deepEqual(dongLedgerColor(null, 100, MAP_PALETTE.dark), MAP_PALETTE.dark.dongEmpty);
  assert.deepEqual(dongLedgerColor(90, 100, MAP_PALETTE.dark), [...MAP_PALETTE.dark.stat[4], 184]);
});

test("business lifecycle and origin formatting distinguish temporary permits and reclassified CVS", () => {
  assert.equal(
    businessLifecycle({
      name: "고군산",
      permittedAt: "2026-10-29",
      closedAt: "2026-11-01",
    }),
    "TEMPORARY",
  );
  assert.equal(
    businessLifecycle({
      name: "오신고식당",
      permittedAt: "2026-10-01",
      closedAt: "2026-10-01",
    }),
    "SAME_DAY_CANCEL",
  );
  assert.equal(
    businessLifecycle({
      name: "오볼리토(한시적)",
      permittedAt: "2026-10-20",
      closedAt: null,
    }),
    "TEMPORARY",
  );
  assert.equal(
    businessLifecycle({
      name: "축제김밥",
      permittedAt: "2026-10-25",
      closedAt: null,
    }),
    "NORMAL",
  );
  assert.equal(businessLifecycleLabel("TEMPORARY"), "한시·단기");
  assert.equal(businessLifecycleLabel("SAME_DAY_CANCEL"), "당일 폐업");
  assert.equal(businessLifecycleLabel("NORMAL"), null);

  assert.deepEqual(
    businessCategoryDisplay({
      categoryId: "rest_cafes",
      categoryName: "휴게음식점",
      subCategoryName: "편의점",
      businessType: "기타 휴게음식점",
      name: "씨유 독립문역점",
      brandReclassified: true,
    }),
    { primary: "편의점", origin: "휴게음식점 · 기타 휴게음식점", brandReclassified: true },
  );
  assert.deepEqual(
    businessCategoryDisplay({
      categoryId: "rest_cafes",
      categoryName: "휴게음식점",
      subCategoryId: "rest_cafes_dabang",
      subCategoryName: "다방",
      businessType: "다방",
      name: "옛다방",
    }),
    { primary: "카페·디저트", origin: "휴게음식점 · 다방", brandReclassified: false },
  );
  assert.deepEqual(
    businessCategoryDisplay({
      categoryId: "bakeries",
      categoryName: "제과점영업",
      businessType: "제과점영업",
      name: "동네빵집",
    }),
    { primary: "카페·디저트", origin: "제과점영업", brandReclassified: false },
  );
  assert.deepEqual(
    businessCategoryDisplay({
      categoryId: "rest_cafes",
      businessType: "커피숍",
      name: "씨유 익산법원점",
    }),
    { primary: "편의점", origin: "휴게음식점 · 커피숍", brandReclassified: true },
  );
});

test("all 16 published permit-metrics snapshots have intact SHA-256 provenance and valid dong coverage", async () => {
  const source = JSON.parse(
    await readFile(new URL("../../../public/data/permit-metrics/source.json", import.meta.url)),
  );
  assert.equal(source.version, 1);
  assert.equal(source.assets.length, 16);
  assert.equal(source.leafCount, 30);

  for (const asset of source.assets) {
    const bytes = await readFile(
      new URL(`../../../public/data/permit-metrics/${asset.filename}`, import.meta.url),
    );
    assert.equal(createHash("sha256").update(bytes).digest("hex"), asset.sha256);
    const data = JSON.parse(bytes);
    const boundaries = JSON.parse(
      await readFile(
        new URL(`../../../public/data/dongs/${asset.regionId}-20261001.geojson`, import.meta.url),
      ),
    );
    assert.ok(
      validPermitMetricsDataset(data, asset.regionId, boundaries),
      `invalid dataset for ${asset.regionId}`,
    );
    assert.equal(asset.dongCount, boundaries.features.length);
    assert.ok(asset.assignedRows > 0, `expected assigned rows for ${asset.regionId}`);
    assert.ok(asset.activeTotal > 0, `expected active stores for ${asset.regionId}`);
  }
});
