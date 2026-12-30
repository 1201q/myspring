import assert from "node:assert/strict";
import test from "node:test";
import { hasHospitalAt, HOSPITAL_POINTS_ID } from "./hospitalLayers.ts";

test("종합병원 레이어가 보이고 마커가 있을 때만 충돌로 판정한다", () => {
  let visibility = "visible";
  const map = {
    getLayer: (id) => id === HOSPITAL_POINTS_ID,
    getLayoutProperty: (id, prop) =>
      id === HOSPITAL_POINTS_ID && prop === "visibility" ? visibility : undefined,
    queryRenderedFeatures: ([x], { layers }) => {
      assert.deepEqual(layers, [HOSPITAL_POINTS_ID]);
      return x < 10 ? [{}] : [];
    },
  };
  assert.equal(hasHospitalAt(map, 5, 0), true);
  assert.equal(hasHospitalAt(map, 20, 0), false);
  visibility = "none";
  assert.equal(hasHospitalAt(map, 5, 0), false);
  assert.equal(hasHospitalAt(null, 5, 0), false);
});
