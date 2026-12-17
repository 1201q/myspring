import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseCsv,
  monthKeys,
  areaNamesMatch,
  sourceRows,
  matchPopulationRow,
  populationSourceBoundaries,
  combinePopulationRows,
} from "./population-source.mjs";

test("CSV keeps thousands separators, escaped quotes, CRLF and quoted newlines", () => {
  assert.deepEqual(parseCsv('"지역","인구"\r\n"가""나\n동","1,234"\r\n'), [
    ["지역", "인구"],
    ['가"나\n동', "1,234"],
  ]);
  assert.throws(() => parseCsv('"unclosed'));
});
test("month range includes endpoints across a year and rejects malformed ranges", () => {
  assert.deepEqual(monthKeys("2025-12", "2026-02"), [
    "2025-12",
    "2026-01",
    "2026-02",
  ]);
  assert.throws(() => monthKeys("2026-13", "2026-14"));
  assert.throws(() => monthKeys("2026-02", "2026-01"));
});
test("matching normalizes observed typography while preserving different area names", () => {
  for (const [boundary, source] of [
    ["홍제1동", "홍제제1동"],
    ["면목3·8동", "면목제3.8동"],
    ["두류1,2동", "두류1.2동"],
    ["경기도 수원시장안구 정자1동", "경기도 수원시 장안구 정자1동"],
    ["세종특별자치시 세종시 한솔동", "세종특별자치시 한솔동"],
  ])
    assert.ok(areaNamesMatch(source, boundary));
  assert.ok(!areaNamesMatch("고덕동", "고덕1동"));
  assert.ok(!areaNamesMatch("홍제1동", "홍제2동"));
});
test("household source preserves 10-digit codes and refuses blanks or duplicate codes", () => {
  const header = ["행정구역", "2026년10월_총인구수", "2026년10월_세대수"];
  const row = ["서울특별시 종로구 청운효자동(1111051500)", "10,589", "4,824"];
  assert.equal(
    sourceRows([header, row], "2026-10", "households").get("1111051500")
      .households,
    4824,
  );
  assert.throws(() => sourceRows([header, row, row], "2026-10", "households"));
  assert.throws(() =>
    sourceRows([header, [row[0], "", "1"]], "2026-10", "households"),
  );
  assert.throws(() => sourceRows([header, row], "2026-09", "households"));
});

test("batch columns omit absent monthly rows while keeping explicit zero counts", () => {
  const data = [
    [
      "행정구역",
      "2008년01월_총인구수",
      "2008년01월_세대수",
      "2008년02월_총인구수",
      "2008년02월_세대수",
    ],
    ["첫동(1100000001)", "", "", "5", "2"],
    ["둘째동(1100000002)", "0", "0", "0", "0"],
  ];
  const january = sourceRows(data, "2008-01", "households", { batch: true });
  assert.equal(january.has("1100000001"), false);
  assert.equal(january.get("1100000002").total, 0);
});

test("conflicts preserve population and households while withholding the age breakdown", () => {
  const age = {
    name: "교방동",
    total: 11644,
    ages: [11645, ...Array(10).fill(0)],
  };
  const households = { name: "교방동", total: 11644, households: 4300 };
  const householdSizes = {
    name: "교방동",
    total: 4300,
    householdSizes: [2000, 1000, 700, 400, 200],
  };
  assert.deepEqual(matchPopulationRow("교방동", age, households, householdSizes), {
    population: 11644,
    households: 4300,
    ages: null,
    householdSizes: [2000, 1000, 700, 400, 200],
    ageConflict: true,
  });
  assert.deepEqual(
    matchPopulationRow("교방동", { ...age, total: 11645 }, households, {
      ...householdSizes,
      total: 4301,
    }),
    {
      population: 11644,
      households: 4300,
      ages: null,
      householdSizes: null,
      ageConflict: true,
      householdSizeConflict: true,
    },
  );
  assert.deepEqual(
    matchPopulationRow("교방동", null, households, {
      ...householdSizes,
      householdSizes: [2001, 1000, 700, 400, 200],
    }),
    {
      population: 11644,
      households: 4300,
      ages: null,
      householdSizes: null,
      householdSizeConflict: true,
    },
  );
  assert.equal(matchPopulationRow("다른동", age, households, householdSizes), null);
});

test("household size source collapses 5+ person households into 5 bins", () => {
  const header = [
    "행정구역",
    "2026년10월_전체세대",
    "2026년10월_1인세대",
    "2026년10월_2인세대",
    "2026년10월_3인세대",
    "2026년10월_4인세대",
    "2026년10월_5인세대",
    "2026년10월_6인세대",
    "2026년10월_7인세대",
    "2026년10월_8인세대",
    "2026년10월_9인세대",
    "2026년10월_10인이상세대",
  ];
  const row = [
    "서울특별시 종로구 청운효자동(1111051500)",
    "4,824",
    "2,000",
    "1,200",
    "800",
    "600",
    "150",
    "50",
    "15",
    "5",
    "3",
    "1",
  ];
  const parsed = sourceRows([header, row], "2026-10", "householdSizes").get(
    "1111051500",
  );
  assert.equal(parsed.total, 4824);
  assert.deepEqual(parsed.householdSizes, [2000, 1200, 800, 600, 224]);
  const negativeRow = [
    "서울특별시 구로구 구로제3동(1153054000)",
    "10,000",
    "-1,238",
    "2,000",
    "2,000",
    "2,000",
    "1,000",
    "0",
    "0",
    "0",
    "0",
    "0",
  ];
  const negativeParsed = sourceRows(
    [header, negativeRow],
    "2026-10",
    "householdSizes",
  ).get("1153054000");
  assert.equal(negativeParsed.householdSizes, null);
  assert.deepEqual(
    matchPopulationRow(
      "서울특별시 구로구 구로3동",
      null,
      { name: "서울특별시 구로구 구로제3동", total: 20000, households: 10000 },
      negativeParsed,
    ),
    {
      population: 20000,
      households: 10000,
      ages: null,
      householdSizes: null,
      householdSizeConflict: true,
    },
  );
});

test("historical source areas follow verified transitions through a merger", () => {
  const boundary = {
    code: "5211357500",
    fullName: "전북특별자치도 전주시 덕진구 금암동",
  };
  const merger = {
    areas: {
      [boundary.code]: {
        name: boundary.fullName,
        sources: [
          ["5211358000", "전북특별자치도 전주시 덕진구 금암1동"],
          ["5211359000", "전북특별자치도 전주시 덕진구 금암2동"],
        ],
      },
    },
  };
  const earlier = {
    areas: {
      5211358000: {
        name: "전북특별자치도 전주시 덕진구 금암1동",
        sources: [["4511358000", "전라북도 전주시 덕진구 금암1동"]],
      },
    },
  };
  assert.deepEqual(
    populationSourceBoundaries(boundary, [merger, earlier]).map(
      ({ code }) => code,
    ),
    ["4511358000", "5211359000"],
  );
  const unrelated = { ...boundary, fullName: "다른동" };
  assert.deepEqual(populationSourceBoundaries(unrelated, [merger]), [
    unrelated,
  ]);
});

test("mergers sum complete predecessors and preserve metric-level missingness", () => {
  const row = {
    population: 4,
    households: 2,
    ages: [4, ...Array(10).fill(0)],
    householdSizes: [1, 1, 0, 0, 0],
  };
  assert.equal(combinePopulationRows([row, null]), null);
  assert.deepEqual(combinePopulationRows([row, row]), {
    population: 8,
    households: 4,
    ages: [8, ...Array(10).fill(0)],
    householdSizes: [2, 2, 0, 0, 0],
    aggregated: true,
  });
  assert.deepEqual(
    combinePopulationRows([
      row,
      {
        ...row,
        ages: null,
        ageConflict: true,
        householdSizes: null,
        householdSizeConflict: true,
      },
    ]),
    {
      population: 8,
      households: 4,
      ages: null,
      householdSizes: null,
      aggregated: true,
      ageConflict: true,
      householdSizeConflict: true,
    },
  );
});
