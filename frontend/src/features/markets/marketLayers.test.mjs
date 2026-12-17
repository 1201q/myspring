import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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

test("발행된 traditional-markets.geojson은 유효한 전국 전통시장 좌표와 유형을 담는다", () => {
  const geojson = JSON.parse(
    readFileSync(
      new URL("../../../public/data/traditional-markets.geojson", import.meta.url),
      "utf8",
    ),
  );
  assert.equal(geojson.type, "FeatureCollection");
  assert.match(geojson.referenceDate, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(geojson.features.length >= 1300);
  assert.equal(
    geojson.features.length + (geojson.excludedWithoutCoordinates ?? 0),
    geojson.totalCount,
  );

  const ids = new Set();
  const categories = new Set();
  for (const feature of geojson.features) {
    assert.equal(feature.type, "Feature");
    assert.equal(feature.geometry?.type, "Point");
    assert.ok(typeof feature.id === "string" && !ids.has(feature.id));
    ids.add(feature.id);

    const [lng, lat] = feature.geometry.coordinates;
    assert.ok(lng >= 124 && lng <= 132, `longitude out of range: ${lng}`);
    assert.ok(lat >= 33 && lat <= 39.5, `latitude out of range: ${lat}`);

    const { name, type, category, stores } = feature.properties;
    assert.ok(typeof name === "string" && name.length > 0);
    assert.ok(typeof type === "string" && type.length > 0);
    assert.ok(["상설장", "상설·정기 병행", "정기장"].includes(category));
    categories.add(category);
    if (stores != null) assert.ok(Number.isInteger(stores) && stores > 0);
  }
  assert.equal(categories.size, 3);
});
