import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_LAYERS, FILL_KEYS, toggleLayerState } from "../ui/layers.ts";
import { areaFillAnchor, COMMERCIAL_RENT_FILL, hasMarketAt } from "./areaLayers.ts";

test("상가를 배경보다 먼저 켜거나 나중에 켜도 배경과 독립적으로 전환된다", () => {
  const rent = "commercialRent";
  const withRent = toggleLayerState(DEFAULT_LAYERS, rent);
  for (const key of FILL_KEYS) {
    const background = toggleLayerState(DEFAULT_LAYERS, key);
    const both = toggleLayerState(background, rent);
    assert.equal(both[key], true);
    assert.equal(both[rent], true);
    assert.deepEqual(toggleLayerState(withRent, key), both);
    assert.deepEqual(toggleLayerState(both, rent), background);
    assert.deepEqual(toggleLayerState(both, key), withRent);
  }
});

test("배경을 바꾸면 상가와 지하철은 유지하고 이전 배경만 끈다", () => {
  const state = ["dong", "commercialRent", "subway", "landPrice"].reduce(
    toggleLayerState,
    DEFAULT_LAYERS,
  );
  assert.deepEqual(state, {
    ...DEFAULT_LAYERS,
    commercialRent: true,
    subway: true,
    landPrice: true,
  });
});

test("상권은 배경보다 위에, 지하철과 라벨보다 아래에 그린다", () => {
  const layers = [
    { id: "subway-lines", type: "line" },
    { id: "labels", type: "symbol" },
  ];
  assert.equal(areaFillAnchor(layers), "subway-lines");
  layers.unshift({ id: COMMERCIAL_RENT_FILL, type: "fill" });
  assert.equal(areaFillAnchor(layers), COMMERCIAL_RENT_FILL);
});

test("표시된 상권 안에서만 배경 팝업을 막는다", () => {
  const map = {
    getLayer: (id) => id === COMMERCIAL_RENT_FILL,
    queryRenderedFeatures: ([x], { layers }) => {
      assert.deepEqual(layers, [COMMERCIAL_RENT_FILL]);
      return x < 10 ? [{}] : [];
    },
  };
  assert.equal(hasMarketAt(map, 5, 0), true);
  assert.equal(hasMarketAt(map, 20, 0), false);
  assert.equal(hasMarketAt({ getLayer: () => undefined }, 5, 0), false);
});
