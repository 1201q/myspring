import assert from "node:assert/strict";
import test from "node:test";
import { hasSchoolAt, SCHOOL_POINTS_ID } from "./schoolLayers.ts";

test("학교 레이어가 보이고 마커가 있을 때만 충돌로 판정한다", () => {
  let visibility = "visible";
  const map = {
    getLayer: (id) => id === SCHOOL_POINTS_ID,
    getLayoutProperty: (id, prop) =>
      id === SCHOOL_POINTS_ID && prop === "visibility" ? visibility : undefined,
    queryRenderedFeatures: ([x], { layers }) => {
      assert.deepEqual(layers, [SCHOOL_POINTS_ID]);
      return x < 10 ? [{}] : [];
    },
  };
  assert.equal(hasSchoolAt(map, 5, 0), true);
  assert.equal(hasSchoolAt(map, 20, 0), false);
  visibility = "none";
  assert.equal(hasSchoolAt(map, 5, 0), false);
  assert.equal(hasSchoolAt(null, 5, 0), false);
});
