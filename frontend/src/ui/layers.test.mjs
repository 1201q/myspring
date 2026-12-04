import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_LAYERS, FILL_KEYS, OVERLAY_KEYS, toggleLayerState } from "./layers.ts";

test("fill layers are a radio group; overlays and panels stack", () => {
  let layers = toggleLayerState(DEFAULT_LAYERS, "dong");
  assert.equal(layers.dong, true);
  layers = toggleLayerState(layers, "sgis");
  assert.deepEqual(
    FILL_KEYS.filter((key) => layers[key]),
    ["sgis"],
  );
  layers = toggleLayerState(layers, "sgis");
  assert.deepEqual(
    FILL_KEYS.filter((key) => layers[key]),
    [],
  );
  for (const key of OVERLAY_KEYS) layers = toggleLayerState(layers, key);
  layers = toggleLayerState(layers, "population");
  assert.deepEqual(
    OVERLAY_KEYS.filter((key) => layers[key]),
    OVERLAY_KEYS,
  );
  assert.equal(layers.population, true);
  assert.equal(layers.rank, DEFAULT_LAYERS.rank);
});
