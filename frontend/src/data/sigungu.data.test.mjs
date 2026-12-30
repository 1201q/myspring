import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

test("every 시군구 asset matches its recorded hash and covers the region dongs", async () => {
  const source = JSON.parse(
    await readFile(new URL("../../public/data/sigungu/source.json", import.meta.url)),
  );
  assert.equal(source.assets.length, 16);
  for (const asset of source.assets) {
    const bytes = await readFile(
      new URL(`../../public/data/sigungu/${asset.filename}`, import.meta.url),
    );
    assert.equal(createHash("sha256").update(bytes).digest("hex"), asset.sha256, asset.filename);
    const data = JSON.parse(bytes);
    const dongs = JSON.parse(
      await readFile(
        new URL(`../../public/data/dongs/${asset.regionId}-20261001.geojson`, import.meta.url),
      ),
    );
    const sggCodes = new Set(dongs.features.map((f) => f.properties.code.slice(0, 5)));
    const own = data.features
      .filter((f) => f.properties.kind !== "si")
      .map((f) => f.properties.code);
    assert.deepEqual(new Set(own), sggCodes, asset.regionId);
    for (const group of data.features.filter((f) => f.properties.kind === "si")) {
      const children = data.features
        .filter((f) => f.properties.parent === group.properties.code)
        .map((f) => f.properties.code);
      assert.deepEqual(
        [...group.properties.members].sort(),
        children.sort(),
        group.properties.label,
      );
    }
    if (asset.regionId === "jeonnamgwangju") {
      const gwangju = data.features.find((f) => f.properties.code === "12200");
      assert.equal(gwangju?.properties.name, "광주 5구");
      assert.deepEqual(
        data.features.filter((f) => f.properties.parent === "12200").map((f) => f.properties.label),
        ["광주 동구", "광주 서구", "광주 남구", "광주 북구", "광주 광산구"],
      );
    }
    for (const f of data.features)
      for (const polygon of f.geometry.coordinates)
        for (const ring of polygon) assert.deepEqual(ring[0], ring.at(-1));
  }
});
