import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_LAYERS,
  FILL_KEYS,
  LEGEND_KEYS,
  POI_ITEMS,
  countActiveMapLayers,
  isDefaultLayers,
  toggleLayerState,
} from "./layers.ts";

test("배경 선택, 범례 탭과 주변 시설은 기존 표시 순서를 유지한다", () => {
  assert.deepEqual(FILL_KEYS, ["dong", "population", "landPrice", "landZones", "elevation"]);
  assert.deepEqual(LEGEND_KEYS, [
    "dong",
    "population",
    "elevation",
    "landZones",
    "landPrice",
    "commercialRent",
    "subway",
    "apartments",
  ]);
  assert.deepEqual(
    POI_ITEMS.map((item) => item.label),
    ["학교", "종합병원", "전통시장", "문화시설"],
  );
});

test("지도 레이어 개수에서 표시 설정은 제외하고 배경은 하나만 센다", () => {
  assert.equal(isDefaultLayers(DEFAULT_LAYERS), true);
  assert.deepEqual(
    Object.keys(DEFAULT_LAYERS).filter((key) => DEFAULT_LAYERS[key]),
    ["rank"],
  );
  assert.equal(countActiveMapLayers(DEFAULT_LAYERS), 0);
  const state = [
    "rank",
    "temporary",
    "dong",
    "landPrice",
    "schools",
    "subway",
    "commercialRent",
  ].reduce(toggleLayerState, DEFAULT_LAYERS);
  assert.equal(isDefaultLayers(state), false);
  assert.equal(countActiveMapLayers(state), 4);
});
