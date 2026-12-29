import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("발행된 hospitals.geojson은 유효한 전국 상급종합·종합병원 좌표를 담는다", () => {
  const geojson = JSON.parse(
    readFileSync(new URL("../../../public/data/hospitals.geojson", import.meta.url), "utf8"),
  );
  assert.equal(geojson.type, "FeatureCollection");
  assert.match(geojson.referenceDate, /^\d{4}-\d{2}$/);
  assert.ok(geojson.features.length >= 300);

  const ids = new Set();
  let tertiary = 0;
  let general = 0;
  for (const feature of geojson.features) {
    assert.equal(feature.type, "Feature");
    assert.equal(feature.geometry?.type, "Point");
    assert.ok(typeof feature.id === "string" && !ids.has(feature.id));
    ids.add(feature.id);

    const [lng, lat] = feature.geometry.coordinates;
    assert.ok(lng >= 124 && lng <= 132, `longitude out of range: ${lng}`);
    assert.ok(lat >= 33 && lat <= 39.5, `latitude out of range: ${lat}`);

    const { name, grade, beds } = feature.properties;
    assert.ok(typeof name === "string" && name.length > 0);
    assert.ok(grade === "상급종합" || grade === "종합병원");
    if (grade === "상급종합") tertiary += 1;
    else general += 1;
    if (beds != null) assert.ok(Number.isInteger(beds) && beds > 0);
  }
  assert.ok(tertiary >= 40, `expected tertiary hospitals, got ${tertiary}`);
  assert.ok(general >= 300, `expected general hospitals, got ${general}`);
});
