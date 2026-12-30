import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  expandPopulationSummary,
  POPULATION_METRICS,
  populationValue,
  validPopulationDataset,
  validPopulationSummary,
} from "./population.ts";

test("all published regions match boundaries, dimensions, population totals and source hashes", async () => {
  const source = JSON.parse(
    await readFile(new URL("../../../public/data/population/source.json", import.meta.url)),
  );
  assert.equal(source.assets.length, 16);
  for (const asset of source.assets) {
    const bytes = await readFile(
      new URL(`../../../public/data/population/${asset.filename}`, import.meta.url),
    );
    assert.equal(createHash("sha256").update(bytes).digest("hex"), asset.sha256);
    const dataset = JSON.parse(bytes);
    const boundaries = JSON.parse(
      await readFile(
        new URL(`../../../public/data/dongs/${asset.regionId}-20261001.geojson`, import.meta.url),
      ),
    );
    assert.ok(validPopulationDataset(dataset, asset.regionId, boundaries), asset.regionId);
    assert.deepEqual(dataset.months, source.months);
    source.coverage
      .filter((x) => x.regionId === asset.regionId)
      .forEach((coverage, i) => {
        const count = boundaries.features.filter(
          (f) => dataset.rows[f.properties.code][i] !== null,
        ).length;
        assert.equal(count, coverage.matched);
        assert.equal(count + coverage.missing.length, coverage.total);
      });
  }
});

test("October 2026 agrees with the downloaded official Seoul example", async () => {
  const dataset = JSON.parse(
    await readFile(new URL("../../../public/data/population/seoul.json", import.meta.url)),
  );
  const october = dataset.months.indexOf("2026-10");
  assert.equal(dataset.rows["1111051500"][october].population, 10589);
  assert.equal(dataset.rows["1111051500"][october].households, 4824);
  assert.equal(dataset.rows["1111051500"][october].householdSizes.length, 5);
  assert.equal(
    dataset.rows["1111051500"][october].householdSizes.reduce((a, b) => a + b, 0),
    4824,
  );
});

test("historical publish preserves household counts on a real age-sum conflict", async () => {
  const dataset = JSON.parse(
    await readFile(new URL("../../../public/data/population/gyeongnam.json", import.meta.url)),
  );
  const october = dataset.months.indexOf("2013-10");
  const conflict = dataset.rows["4812561000"][october];
  assert.equal(conflict.population, 19574);
  assert.equal(conflict.households, 7891);
  assert.equal(conflict.aggregated, true);
  assert.equal(conflict.ages, null);
  assert.equal(conflict.ageConflict, true);
});

test("published populations resolve across administrative code changes", async () => {
  for (const [region, month, code, population] of [
    ["gangwon", "2023-05", "5111025000", 7262],
    ["jeonbuk", "2023-12", "5211151000", 9759],
    ["jeonbuk", "2023-12", "5211357500", 17345],
    ["jeonnamgwangju", "2026-06", "1211051000", 8694],
    ["jeonnamgwangju", "2026-06", "1230069700", 31501],
    ["daegu", "2008-01", "2772037000", 1651],
    ["chungnam", "2008-01", "4413125000", 27422],
    ["sejong", "2012-06", "3611036000", 7912],
    ["incheon", "2025-10", "2812551000", 4437],
    ["chungbuk", "2025-10", "4377025600", 19683],
  ]) {
    const dataset = JSON.parse(
      await readFile(new URL(`../../../public/data/population/${region}.json`, import.meta.url)),
    );
    assert.equal(dataset.rows[code][dataset.months.indexOf(month)].population, population);
  }
});

test("Bucheon uses individual dongs before and after the metropolitan-dong period", async () => {
  const dataset = JSON.parse(
    await readFile(new URL("../../../public/data/population/gyeonggi.json", import.meta.url)),
  );
  const rows = dataset.rows["4119251000"];
  for (const [month, population] of [
    ["2016-06", 13788],
    ["2016-07", 13758],
    ["2019-06", 13131],
    ["2019-07", null],
    ["2023-12", null],
    ["2024-01", 12039],
  ]) {
    assert.equal(rows[dataset.months.indexOf(month)]?.population ?? null, population, month);
  }
});

test("Godeok combines both successors after the October 2026 split", async () => {
  const dataset = JSON.parse(
    await readFile(new URL("../../../public/data/population/gyeonggi.json", import.meta.url)),
  );
  const rows = dataset.rows["4122066000"];
  const september = rows[dataset.months.indexOf("2026-09")];
  const october = rows[dataset.months.indexOf("2026-10")];
  const november = rows[dataset.months.indexOf("2026-11")];
  assert.equal(september.population, 67920);
  assert.equal(september.aggregated, undefined);
  assert.equal(october.population, 68069);
  assert.equal(october.households, 29974);
  assert.equal(october.aggregated, true);
  assert.equal(populationValue(october, september, "change"), 149);
  assert.equal(november.population, 68370);
});

test("all 16 published summary snapshots validate and preserve 100% parity with full datasets", async () => {
  const source = JSON.parse(
    await readFile(new URL("../../../public/data/population/source.json", import.meta.url)),
  );
  const metrics = Object.keys(POPULATION_METRICS);
  for (const asset of source.assets) {
    const full = JSON.parse(
      await readFile(
        new URL(`../../../public/data/population/${asset.filename}`, import.meta.url),
      ),
    );
    const summary = JSON.parse(
      await readFile(
        new URL(`../../../public/data/population/${asset.regionId}-summary.json`, import.meta.url),
      ),
    );
    const boundaries = JSON.parse(
      await readFile(
        new URL(`../../../public/data/dongs/${asset.regionId}-20261001.geojson`, import.meta.url),
      ),
    );
    assert.ok(validPopulationSummary(summary, asset.regionId, boundaries), asset.regionId);
    const expanded = expandPopulationSummary(summary);
    const lastIdx = full.months.length - 1;
    const prevIdx = lastIdx - 1;
    const semasIdx = full.months.indexOf("2026-09");

    for (const {
      properties: { code },
    } of boundaries.features) {
      // Exact parity on latest & previous month full rows + all 6 map metrics
      assert.deepEqual(
        expanded.rows[code][lastIdx],
        full.rows[code][lastIdx],
        `${asset.regionId}:${code}:cur`,
      );
      assert.deepEqual(
        expanded.rows[code][prevIdx],
        full.rows[code][prevIdx],
        `${asset.regionId}:${code}:prev`,
      );
      for (const m of metrics) {
        assert.equal(
          populationValue(expanded.rows[code][lastIdx], expanded.rows[code][prevIdx], m),
          populationValue(full.rows[code][lastIdx], full.rows[code][prevIdx], m),
          `${asset.regionId}:${code}:${m}`,
        );
      }
      // Exact parity on recent SEMAS reference month population
      assert.equal(
        expanded.rows[code][semasIdx]?.population ?? null,
        full.rows[code][semasIdx]?.population ?? null,
        `${asset.regionId}:${code}:semas`,
      );
      // Exact parity on 19-year annual series per dong (including Bucheon boundary gaps)
      const yearlyOf = (rows) => {
        const byYear = new Map();
        for (let i = 0; i < full.months.length; i++) {
          const r = rows[i];
          if (r && r.population > 0) byYear.set(Number(full.months[i].slice(0, 4)), r.population);
        }
        return [...byYear.entries()];
      };
      assert.deepEqual(
        yearlyOf(expanded.rows[code]),
        yearlyOf(full.rows[code]),
        `${asset.regionId}:${code}:yearly`,
      );
    }
  }
});
