import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { validPermitMetricsDataset } from "./permitMetrics.ts";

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
