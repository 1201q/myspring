import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

test("all regional assets have intact provenance, unique administrative codes, valid WGS84 closed rings", async () => {
  const source = JSON.parse(
    await readFile(new URL("../../../public/data/dongs/source.json", import.meta.url)),
  );
  assert.equal(source.assets.length, 16);
  const seen = new Set();
  for (const asset of source.assets) {
    const bytes = await readFile(
      new URL(`../../../public/data/dongs/${asset.filename}`, import.meta.url),
    );
    assert.equal(createHash("sha256").update(bytes).digest("hex"), asset.sha256);
    const data = JSON.parse(bytes);
    assert.equal(data.features.length, asset.count);
    for (const f of data.features) {
      assert.ok(!seen.has(f.properties.code));
      seen.add(f.properties.code);
      assert.equal(f.properties.boundaryVersion, source.version);
      for (const polygon of f.geometry.type === "Polygon"
        ? [f.geometry.coordinates]
        : f.geometry.coordinates) {
        for (const ring of polygon) {
          assert.ok(ring.length >= 4);
          assert.deepEqual(ring[0], ring.at(-1));
          for (const [x, y] of ring) assert.ok(x >= 123 && x <= 133 && y >= 31 && y <= 40);
        }
      }
    }
  }
});
