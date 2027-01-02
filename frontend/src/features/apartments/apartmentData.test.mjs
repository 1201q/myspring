import assert from "node:assert/strict";
import test from "node:test";
import { summarizeApartments } from "./apartmentData.ts";

const sample = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      geometry: { type: "Point", coordinates: [127.02, 37.52] },
      properties: {
        id: "1",
        n: "신축대단지",
        u: 1000,
        d: 10,
        ym: 202412,
        dt: "2024-12-01",
        a: "서울 강남구",
        f: 35,
      },
    },
    {
      type: "Feature",
      geometry: { type: "Point", coordinates: [127.03, 37.53] },
      properties: {
        id: "2",
        n: "구축단지",
        u: 500,
        d: 5,
        ym: 199412,
        dt: "1994-12-01",
        a: "서울 강남구",
        f: 15,
      },
    },
    {
      type: "Feature",
      geometry: { type: "Point", coordinates: [128.0, 36.0] },
      properties: {
        id: "3",
        n: "경계밖단지",
        u: 2000,
        d: 20,
        ym: 202001,
        dt: "2020-01-01",
        a: "타지역",
      },
    },
  ],
};

const box = {
  type: "Polygon",
  coordinates: [
    [
      [127.0, 37.5],
      [127.1, 37.5],
      [127.1, 37.6],
      [127.0, 37.6],
      [127.0, 37.5],
    ],
  ],
};

test("경계 폴리곤 안의 아파트만 집계하고 연식·신규 입주·상위 단지를 계산한다", () => {
  const res = summarizeApartments(sample, box, 202612, 5);
  assert.equal(res.complexCount, 2);
  assert.equal(res.totalUnits, 1500);
  // Weighted avg age: (1000*2y + 500*32y) / 1500 = 12.0y
  assert.equal(res.avgAgeYears, 12);
  assert.equal(res.recent5yComplexes, 1);
  assert.equal(res.recent5yUnits, 1000);
  assert.equal(res.bands[0].units, 1000);
  assert.equal(res.bands[3].units, 500);
  assert.deepEqual(
    res.topComplexes.map((c) => c.name),
    ["신축대단지", "구축단지"],
  );
});

test("경계가 null이면 지역 전체 단지를 세대수 순으로 집계한다", () => {
  const res = summarizeApartments(sample, null, 202612, 2);
  assert.equal(res.complexCount, 3);
  assert.equal(res.totalUnits, 3500);
  assert.deepEqual(
    res.topComplexes.map((c) => c.name),
    ["경계밖단지", "신축대단지"],
  );
});
