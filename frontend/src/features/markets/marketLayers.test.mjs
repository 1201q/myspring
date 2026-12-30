import assert from "node:assert/strict";
import test from "node:test";
import { hasTraditionalMarketAt, TRADITIONAL_MARKET_POINTS_ID } from "./marketLayers.ts";

test("전통시장 레이어가 보이고 마커가 있을 때만 충돌로 판정한다", () => {
  let visibility = "visible";
  const map = {
    getLayer: (id) => id === TRADITIONAL_MARKET_POINTS_ID,
    getLayoutProperty: (id, prop) =>
      id === TRADITIONAL_MARKET_POINTS_ID && prop === "visibility" ? visibility : undefined,
    queryRenderedFeatures: ([x], { layers }) => {
      assert.deepEqual(layers, [TRADITIONAL_MARKET_POINTS_ID]);
      return x < 10 ? [{}] : [];
    },
  };
  assert.equal(hasTraditionalMarketAt(map, 5, 0), true);
  assert.equal(hasTraditionalMarketAt(map, 20, 0), false);
  visibility = "none";
  assert.equal(hasTraditionalMarketAt(map, 5, 0), false);
  assert.equal(hasTraditionalMarketAt(null, 5, 0), false);
});
