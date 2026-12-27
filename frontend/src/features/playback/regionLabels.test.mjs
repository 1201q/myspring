import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { labelPoint } from "../../lib/labelPoint.ts";
import { createPolygonLocator } from "../../lib/geo.ts";
import { regionLabels } from "./regionLabels.ts";

const read = (path) =>
  JSON.parse(readFileSync(new URL(`../../../public/data/${path}`, import.meta.url), "utf8"));
const square = (x, y, size) => ({
  type: "Polygon",
  coordinates: [
    [
      [x, y],
      [x + size, y],
      [x + size, y + size],
      [x, y + size],
      [x, y],
    ],
  ],
});
const inside = (geometry, [x, y]) => createPolygonLocator([geometry])(x, y) === 0;

test("라벨 지점은 굽은 지역과 섬이 많은 지역에서도 경계 안에 있다", () => {
  const u = {
    type: "Polygon",
    coordinates: [
      [
        [0, 0],
        [3, 0],
        [3, 3],
        [2, 3],
        [2, 1],
        [1, 1],
        [1, 3],
        [0, 3],
        [0, 0],
      ],
    ],
  };
  assert.ok(inside(u, labelPoint(u).position));
  const islands = {
    type: "MultiPolygon",
    coordinates: [square(0, 0, 0.1).coordinates, square(5, 5, 1).coordinates],
  };
  const [x, y] = labelPoint(islands).position;
  assert.ok(x > 5 && x < 6 && y > 5 && y < 6);
  for (const path of [
    "regions-20261001.geojson",
    "sigungu/incheon-20261001.geojson",
    "sigungu/jeonnamgwangju-20261001.geojson",
    "dongs/seoul-20261001.geojson",
  ])
    for (const f of read(path).features)
      assert.ok(inside(f.geometry, labelPoint(f.geometry).position), `${path} ${f.id}`);
});

test("행정동이 펼쳐지면 고른 시군구 이름은 빼고 주변 시군구는 흐리게 표시한다", () => {
  const feature = (properties, size) => ({ properties, geometry: square(0, 0, size) });
  const options = {
    regions: { features: [feature({ id: "gyeonggi", name: "경기" }, 3)] },
    areas: {
      features: [
        feature({ code: "10001", name: "가구" }, 1),
        feature({ code: "10002", name: "나구" }, 2),
      ],
    },
    dongs: null,
    selectedArea: "10001",
  };
  const names = (labels) => labels.features.map((f) => f.properties.name);
  const before = regionLabels(options);
  assert.deepEqual(names(before), ["경기", "가구", "나구"]);
  assert.ok(before.features.every((f) => !f.properties.faded));
  // 넓은 시군구가 먼저 배치됩니다.
  assert.ok(before.features[2].properties.order < before.features[1].properties.order);

  const after = regionLabels({
    ...options,
    dongs: { features: [feature({ code: "1000151000", name: "가동" }, 0.1)] },
  });
  assert.deepEqual(names(after), ["경기", "나구", "가동"]);
  assert.deepEqual(
    after.features.map((f) => f.properties.faded),
    [false, true, false],
  );
  const [region, area, dong] = after.features.map((f) => f.properties.order);
  assert.ok(dong < area && area < region);
});
