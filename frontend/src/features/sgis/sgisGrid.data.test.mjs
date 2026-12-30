import assert from "node:assert/strict";
import fs from "node:fs";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { PMTiles } from "pmtiles";

test("published SGIS PMTiles archive contains valid 1km/500m/100m vector tiles and index years", async () => {
  const base = new URL("../../../public/data/sgis-census/", import.meta.url);
  const index = JSON.parse(await readFile(new URL("index.json", base), "utf8"));
  assert.deepEqual(index.years, [2024, 2023, 2022, 2021, 2020, 2019, 2018, 2017, 2016, 2015]);
  const archivePath = fileURLToPath(new URL("sgis-census.pmtiles", base));
  const fd = fs.openSync(archivePath, "r");
  try {
    const reader = new PMTiles({
      getKey: () => archivePath,
      async getBytes(offset, length) {
        const buf = Buffer.alloc(length);
        const bytesRead = fs.readSync(fd, buf, 0, length, offset);
        return { data: buf.buffer.slice(buf.byteOffset, buf.byteOffset + bytesRead) };
      },
    });
    const header = await reader.getHeader();
    assert.equal(header.specVersion, 3);
    assert.equal(header.minZoom, 5);
    assert.equal(header.maxZoom, 12);
    assert.ok(header.numAddressedTiles > 2000);
    const meta = await reader.getMetadata();
    assert.deepEqual(
      meta.vector_layers.map((l) => l.id),
      ["grid_1000", "grid_500", "grid_100"],
    );
    const gangnamZ12 = await reader.getZxy(12, 3493, 1586);
    assert.ok(gangnamZ12?.data && gangnamZ12.data.byteLength > 1000);
  } finally {
    fs.closeSync(fd);
  }
});
