import assert from "node:assert/strict";
import { test } from "node:test";
import { pointOpacityAtZoom, selectModePointOpacity } from "../features/playback/businessLayers.ts";
import { quantizeZoom } from "./zoomBucket.ts";

test("quantizeZoom preserves all opacity and count-badge thresholds across zooms 6..18", () => {
  for (let tenth = 60; tenth <= 180; tenth++) {
    const z = tenth / 10;
    const q = quantizeZoom(z);
    for (const boost of [false, true]) {
      for (const hasOverlay of [false, true]) {
        assert.equal(
          pointOpacityAtZoom(q, boost, hasOverlay),
          pointOpacityAtZoom(z, boost, hasOverlay),
          `z=${z} boost=${boost} hasOverlay=${hasOverlay}`,
        );
      }
    }
    assert.equal(selectModePointOpacity(q), selectModePointOpacity(z), `selectMode z=${z}`);
    assert.equal(q >= 15, z >= 15, `showLocationCounts z=${z}`);
  }
});

test("quantizeZoom collapses intermediate zoom frames into at most 5 stable buckets", () => {
  const buckets = new Set();
  for (let tenth = 60; tenth <= 180; tenth++) buckets.add(quantizeZoom(tenth / 10));
  assert.deepEqual([...buckets], [9, 10, 11, 13, 15]);
});
