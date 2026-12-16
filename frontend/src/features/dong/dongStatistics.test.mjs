import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { assignPoints, buildDongIndex, createDongLocator, dongColor } from "./dongStatistics.ts";
import { MAP_PALETTE } from "../../lib/theme.ts";

const square = (x, y, size = 1) => [
  [x, y],
  [x + size, y],
  [x + size, y + size],
  [x, y + size],
  [x, y],
];
const feature = (code, coordinates, type = "Polygon") => ({
  type: "Feature",
  properties: { code, name: code, fullName: code, boundaryVersion: "20261001" },
  geometry: { type, coordinates },
});
const boundaries = {
  type: "FeatureCollection",
  features: [
    feature("a", [square(0, 0), square(0.2, 0.2, 0.2)]),
    feature("b", [[square(1, 0)], [square(3, 0)]], "MultiPolygon"),
  ],
};
const points = (rows) => ({
  length: rows.length,
  pos: new Float64Array(rows.flatMap((r) => r.slice(0, 2))),
  month: new Float32Array(rows.map((r) => r[2])),
  cat: new Float32Array(rows.map((r) => r[3])),
  ids: new Uint32Array(rows.map((r) => r[4])),
  temp: new Uint8Array(rows.map((r) => r[5] ?? 0)),
});

test("dong index switches instantly between including and excluding temporary events", () => {
  const index = buildDongIndex(
    boundaries,
    [
      points([
        [0.1, 0.1, 10, 0, 1, 0], // normal
        [0.1, 0.1, 10, 0, 2, 1], // temporary festival booth
      ]),
      points([
        [0.1, 0.1, 11, 0, 2, 1], // temporary booth closes next month
      ]),
    ],
    10,
    11,
    1,
  );
  assert.deepEqual(index(10, 11, [0], true).counts[0], { open: 2, close: 1 });
  assert.deepEqual(index(10, 11, [0], false).counts[0], { open: 1, close: 0 });
  assert.deepEqual(index.detail(0, 11, [0], false).months, [
    [1, 0],
    [0, 0],
  ]);
});

test("card history starts at the first available month and rolls over after 12 months", () => {
  const index = buildDongIndex(
    boundaries,
    [points([[0.1, 0.1, 20, 0, 1]]), points([[0.1, 0.1, 32, 0, 1]])],
    20,
    32,
    1,
  );
  assert.deepEqual(index.detail(0, 20, [0]).months, [[1, 0]]);
  const { months } = index.detail(0, 32, [0]);
  assert.equal(months.length, 12);
  assert.deepEqual(months[0], [0, 0]);
  assert.deepEqual(months.at(-1), [0, 1]);
});

test("spatial assignment preserves holes, islands, shared borders and unmatched coordinates", () => {
  const locate = createDongLocator(boundaries);
  assert.equal(locate(0.1, 0.1), 0);
  assert.equal(locate(0.3, 0.3), -1);
  assert.equal(locate(1.5, 0.5), 1);
  assert.equal(locate(3.5, 0.5), 1);
  assert.equal(locate(1, 0.5), 0);
  assert.equal(locate(5, 5), -1);
  assert.equal(locate(NaN, 0), -1);
});
test("assigns each point its dong once per business, -1 outside every dong", () => {
  const assignments = assignPoints(boundaries, [
    points([
      [0.1, 0.1, 0, 0, 1],
      [1.5, 0.5, 1, 1, 2],
      [5, 5, 1, 0, 3],
    ]),
    points([[0.1, 0.1, 1, 0, 1]]),
  ]);
  assert.deepEqual(
    assignments.map((a) => [...a]),
    [[0, 1, -1], [0]],
  );
  assert.ok(assignments.every((a) => a instanceof Int32Array));
});
test("monthly category sums count openings and closures independently and conserve unmatched events", () => {
  const query = buildDongIndex(
    boundaries,
    [
      points([
        [0.1, 0.1, 0, 0, 1],
        [1.5, 0.5, 1, 1, 2],
        [5, 5, 1, 0, 3],
        [0.1, 0.1, 2, 1, 4],
      ]),
      points([
        [0.1, 0.1, 1, 0, 1],
        [1.5, 0.5, 2, 1, 2],
      ]),
    ],
    0,
    2,
    2,
  );
  assert.deepEqual(query(0, 2, [0, 1]), {
    counts: [
      { open: 2, close: 1 },
      { open: 1, close: 1 },
    ],
    unassigned: { open: 1, close: 0 },
  });
  assert.deepEqual(query(1, 1, [0]), {
    counts: [
      { open: 0, close: 1 },
      { open: 0, close: 0 },
    ],
    unassigned: { open: 1, close: 0 },
  });
  assert.deepEqual(query(2, 2, [1]).counts, [
    { open: 1, close: 0 },
    { open: 0, close: 1 },
  ]);
  assert.deepEqual(query(0, 2, []).counts, [
    { open: 0, close: 0 },
    { open: 0, close: 0 },
  ]);
  const palette = MAP_PALETTE.dark;
  assert.notDeepEqual(
    dongColor({ open: 0, close: 0 }, 1, palette),
    dongColor({ open: 1, close: 1 }, 1, palette),
  );
});
test("dong colors diverge from the even step toward open (teal) and close (orange) ramps", () => {
  for (const palette of Object.values(MAP_PALETTE)) {
    assert.deepEqual(dongColor({ open: 0, close: 0 }, 9, palette), palette.dongEmpty);
    assert.deepEqual(dongColor({ open: 2, close: 2 }, 9, palette), [...palette.dong[3], 184]);
    assert.deepEqual(dongColor({ open: 2, close: 0 }, 9, palette), [...palette.dong[4], 184]);
    assert.deepEqual(dongColor({ open: 9, close: 0 }, 9, palette), [...palette.dong[6], 184]);
    assert.deepEqual(dongColor({ open: 0, close: 5 }, 9, palette), [...palette.dong[1], 184]);
    assert.deepEqual(dongColor({ open: 0, close: 90 }, 9, palette), [...palette.dong[0], 184]);
  }
});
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
