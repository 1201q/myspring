// LOCALDATA 2026-12-09 pooled tuples. Residual rows are synthetic, never individual peers.
const seoul = [
  239557, 20138, 21150, 118650, 107274, 124253, 83126, 125143, 66542, 34177245, 239548, 6486,
];
const jongno = [10230, 714, 518, 3321, 3120, 3475, 2658, 3753, 2382, 1824219, 10230, 166];
const gahoe = [317, 32, 33, 136, 128, 134, 99, 121, 81, 48653, 317, 2];
const minus = (a, b) => a.map((x, i) => x - b[i]);

export function fixture(
  rows = [
    ["1111060000", "종로구 가회동", gahoe, 3496],
    ["1111099999", "종로구 잔여", minus(jongno, gahoe), 135392 - 3496],
    ["1199999999", "기타구 잔여", minus(seoul, jongno), 9267084 - 135392],
  ],
  areas = [
    ["11110", "종로구"],
    ["11999", "기타구"],
  ],
  regionId = "seoul",
  regionName = "서울",
) {
  const byCode = (fn) => Object.fromEntries(rows.map(([code, , t, p]) => [code, fn(t, p)]));
  return {
    regionId,
    regionName,
    areaCode: null,
    dongCode: null,
    boundaries: {
      features: rows.map(([code, label]) => ({
        properties: { code, name: label.split(" ").at(-1), fullName: regionName + " " + label },
      })),
    },
    sigunguData: {
      features: areas.map(([code, name, kind = "sgg", parent = null, members]) => ({
        properties: { code, name, label: name, kind, parent, members },
      })),
    },
    metrics: {
      regionId,
      sourceAsOf: "2026-12-09",
      windowMonths: 12,
      cohortWindowYears: 5,
      leaves: [
        {
          code: 0,
          id: "general_restaurants_korean",
          name: "한식·구이",
          categoryId: "general_restaurants",
        },
      ],
      dongs: byCode((t) => ({ 0: t })),
    },
    population: {
      regionId,
      months: ["2026-11"],
      rows: byCode((_, population) => [
        { population, households: null, ages: null, householdSizes: null },
      ]),
    },
  };
}

export function cityFixture() {
  const row = (n) => [n, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  return fixture(
    [
      ["4111156000", "수원시 장안구 A", row(10), 500],
      ["4111356000", "수원시 권선구 B", row(20), 500],
      ["4122056000", "평택시 C", row(70), 500],
    ],
    [
      ["41110", "수원시", "si", null, ["41111", "41113"]],
      ["41111", "장안구", "gu", "41110"],
      ["41113", "권선구", "gu", "41110"],
      ["41220", "평택시"],
    ],
    "gyeonggi",
    "경기",
  );
}
