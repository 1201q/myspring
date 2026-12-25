import assert from "node:assert/strict";
import fs from "node:fs";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { PMTiles } from "pmtiles";
import {
  formatSgisValue,
  jobRatioClass,
  jobRatioLabel,
  jobRatioValue,
  sgisColors,
} from "./sgisGrid.ts";
import { MAP_PALETTE } from "../../lib/theme.ts";

test("jobRatioValue separates office-only, residential-only, balanced, and suppressed cells", () => {
  assert.equal(jobRatioValue(null, null), null);
  assert.equal(jobRatioValue(0, 0), null);
  assert.equal(jobRatioValue(0, null), null);
  assert.equal(jobRatioValue(120, 0), Infinity);
  assert.equal(jobRatioValue(120, null), Infinity);
  assert.equal(jobRatioValue(0, 120), 0);
  assert.equal(jobRatioValue(null, 120), 0);
  assert.equal(jobRatioValue(200, 100), 2);
});

test("jobRatioClass and labels map the 7 diverging bands cleanly", () => {
  assert.equal(jobRatioClass(0), 0);
  assert.equal(jobRatioClass(0.24), 0);
  assert.equal(jobRatioClass(0.25), 1);
  assert.equal(jobRatioClass(0.5), 2);
  assert.equal(jobRatioClass(1.0), 3);
  assert.equal(jobRatioClass(1.5), 4);
  assert.equal(jobRatioClass(3.0), 5);
  assert.equal(jobRatioClass(5.0), 6);
  assert.equal(jobRatioClass(Infinity), 6);
  assert.equal(jobRatioLabel(Infinity), "업무 전용");
  assert.equal(jobRatioLabel(0), "주거 전용");
  assert.equal(jobRatioLabel(1.0), "직주 균형");
  assert.equal(formatSgisValue(Infinity, "jobRatio"), "업무 전용");
  assert.equal(formatSgisValue(2.456, "jobRatio"), "2.46배");
  assert.equal(formatSgisValue(0, "workers"), "비공개(소수)");
  assert.equal(formatSgisValue(15, "businesses"), "15개");
});

test("sgisColors returns 7 diverging classes for jobRatio and 6 stat classes for level metrics", () => {
  for (const palette of Object.values(MAP_PALETTE)) {
    assert.equal(sgisColors("jobRatio", 1000, palette).length, 7);
    assert.equal(sgisColors("workers", 1000, palette).length, 6);
    assert.equal(sgisColors("businesses", 100, palette).length, 6);
    assert.equal(sgisColors("population", 500, palette).length, 6);
  }
});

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
