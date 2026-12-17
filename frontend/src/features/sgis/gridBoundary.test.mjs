import assert from "node:assert/strict";
import test from "node:test";
import { gridBoundary } from "./gridBoundary.ts";

const box = (x, y, width, height = width) => [
  [x, y], [x + width, y], [x + width, y + height], [x, y + height], [x, y],
];

test("keeps whole cells overlapping the region, including cells centered outside it", () => {
  const contains = gridBoundary({ type: "Polygon", coordinates: [box(0, 0, 2)] });
  assert.ok(contains(box(0.5, 0.5, 1)));
  const crossing = box(1.9, 0.5, 1);
  assert.ok(contains(crossing));
  assert.ok(contains(crossing.toReversed()));
  assert.ok(!contains(box(2, 0.5, 1)));
  assert.ok(!contains(box(2.1, 0.5, 1)));
});

test("handles islands, holes, and edge-only contact inside the region bounds", () => {
  const contains = gridBoundary({
    type: "MultiPolygon",
    coordinates: [[box(0, 0, 6), box(1, 1, 4)], [box(9, 0, 0.5)]],
  });
  assert.ok(!contains(box(2, 2, 1)));
  assert.ok(!contains(box(1, 1, 1)));
  assert.ok(contains(box(0.9, 2, 1)));
  assert.ok(contains(box(8.75, -0.5, 1)));
  assert.ok(!contains(box(7, 0, 1)));
});
