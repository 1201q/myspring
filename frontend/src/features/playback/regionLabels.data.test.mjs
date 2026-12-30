import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createPolygonLocator } from "../../lib/geo.ts";
import { labelPoint } from "../../lib/labelPoint.ts";

const read = (path) =>
  JSON.parse(readFileSync(new URL(`../../../public/data/${path}`, import.meta.url), "utf8"));
const inside = (geometry, [x, y]) => createPolygonLocator([geometry])(x, y) === 0;

test("발행된 지역·시군구·행정동 경계의 라벨 지점이 모두 경계 안에 있다", () => {
  for (const path of [
    "regions-20261001.geojson",
    "sigungu/incheon-20261001.geojson",
    "sigungu/jeonnamgwangju-20261001.geojson",
    "dongs/seoul-20261001.geojson",
  ])
    for (const f of read(path).features)
      assert.ok(inside(f.geometry, labelPoint(f.geometry).position), `${path} ${f.id}`);
});
