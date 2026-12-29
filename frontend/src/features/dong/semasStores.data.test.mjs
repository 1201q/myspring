import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { buildDongSemasSummary, validSemasStoresDataset } from "./semasStores.ts";

test("all 16 published SEMAS store snapshots have intact SHA-256 provenance and exact internal sums", async () => {
  const source = JSON.parse(
    await readFile(new URL("../../../public/data/semas-stores/source.json", import.meta.url), "utf8"),
  );
  assert.equal(source.version, 1);
  assert.equal(source.asOfMonth, "2026-09");
  assert.equal(source.assets.length, 16);
  assert.ok(source.totalRows > 2_000_000, `expected >2M nationwide stores, got ${source.totalRows}`);

  for (const asset of source.assets) {
    const raw = await readFile(
      new URL(`../../../public/data/semas-stores/${asset.file}`, import.meta.url),
    );
    const sha256 = createHash("sha256").update(raw).digest("hex");
    assert.equal(sha256, asset.sha256, `SHA-256 mismatch for ${asset.file}`);

    const dataset = JSON.parse(raw.toString("utf8"));
    const boundaries = JSON.parse(
      await readFile(
        new URL(`../../../public/data/dongs/${asset.regionId}-20261001.geojson`, import.meta.url),
        "utf8",
      ),
    );
    assert.equal(
      validSemasStoresDataset(dataset, asset.regionId, boundaries),
      true,
      `invalid dataset for ${asset.regionId}`,
    );

    const g2Idx = dataset.majors.findIndex((m) => m.id === "G2");
    assert.equal(g2Idx, 1);
    for (const [code, entry] of Object.entries(dataset.dongs)) {
      const mSum = entry.m.reduce((a, b) => a + b, 0);
      assert.ok(mSum <= entry.t, `major sum exceeds total in ${asset.regionId}/${code}`);
      const rSum = entry.r.reduce((a, b) => a + b, 0);
      assert.equal(rSum, entry.m[g2Idx], `retail sub-sum must equal G2 in ${asset.regionId}/${code}`);
    }
  }
});

test("buildDongSemasSummary computes total, density benchmarks, 10 majors, and 6 non-permit highlights on Seoul", async () => {
  const [boundaries, semas, population] = await Promise.all([
    readFile(new URL("../../../public/data/dongs/seoul-20261001.geojson", import.meta.url), "utf8").then(
      JSON.parse,
    ),
    readFile(new URL("../../../public/data/semas-stores/seoul.json", import.meta.url), "utf8").then(
      JSON.parse,
    ),
    readFile(new URL("../../../public/data/population/seoul.json", import.meta.url), "utf8").then(
      JSON.parse,
    ),
  ]);

  const seongsu = boundaries.features.find((f) => f.properties.fullName.includes("성수1가1동"));
  assert.ok(seongsu);

  const summary = buildDongSemasSummary({
    dongCode: seongsu.properties.code,
    regionName: "서울",
    boundaries,
    semas,
    population,
  });

  assert.ok(summary);
  assert.equal(summary.asOfMonth, "2026.09");
  assert.ok(summary.total > 500);
  assert.ok(summary.densityPer1000 !== null && summary.densityPer1000 > 0);
  assert.ok(summary.districtDensityPer1000 !== null);
  assert.ok(summary.regionDensityPer1000 !== null);
  assert.equal(summary.majors.length, 10);
  assert.equal(summary.nonPermit.length, 6);
  const apparel = summary.nonPermit.find((x) => x.id === "apparel");
  assert.ok(apparel && apparel.count > 0);
});
