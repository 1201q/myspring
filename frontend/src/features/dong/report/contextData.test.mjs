import test from "node:test";
import assert from "node:assert/strict";
import { fixture, cityFixture } from "./fixtures.mjs";
import { buildScopeReport } from "../dongReport.ts";
import { buildReportModel } from "./reportModel.ts";
import { demographics, jobs, similarRegions, edges } from "./contextData.ts";
function ready(i) {
  const model = buildReportModel(i, buildScopeReport(i));
  assert.equal(model.status, "ready");
  return model;
}
test("age cohorts pool people, combine 80+ and use direct parent for age markers", () => {
  const input = { ...fixture(), areaCode: "11110", dongCode: "1111060000" };
  for (const [row] of Object.values(input.population.rows)) {
    row.ages = [row.population - 6, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3];
    row.households = 100;
    row.householdSizes = [20, 20, 20, 20, 20];
  }
  const d = demographics(input, ready(input));
  assert.equal(d.current.ages.counts[8], 6);
  assert.equal(d.current.sizes.shares[0], 20);
  assert.equal(d.parent.name, "종로구");
  assert.equal(d.parent.ages.shares[8], 1200 / 135392);
  assert.equal(d.region.ages.shares[8], 1800 / 9267084);
  const city = { ...cityFixture(), areaCode: "41111" };
  assert.equal(demographics(city, ready(city)).parent.name, "수원시");
  // Single-area region (e.g. Sejong 36110) must not compare itself to an identical parent.
  const singleArea = {
    ...fixture(
      [
        ["3611051000", "한솔동", [20, 2, 1, 10, 8, 10, 7, 10, 5, 120, 20, 0], 1000],
        ["3611052000", "도담동", [30, 3, 2, 10, 8, 10, 7, 10, 5, 180, 30, 0], 1500],
      ],
      [["36110", "세종시"]],
    ),
    regionId: "sejong",
    regionName: "세종",
    areaCode: "36110",
  };
  singleArea.metrics.regionId = "sejong";
  singleArea.population.regionId = "sejong";
  for (const [row] of Object.values(singleArea.population.rows)) {
    row.ages = [row.population, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    row.households = 100;
    row.householdSizes = [20, 20, 20, 20, 20];
  }
  assert.equal(demographics(singleArea, ready(singleArea)).parent, null);
});
test("SGIS excludes population gaps without falling back to registration counts", () => {
  const c = ready({ ...cityFixture(), areaCode: "41110" }).comparison;
  const data = {
    year: 2024,
    dongs: { 4111156000: [2, 12, 6], 4111356000: [10, 200, 0], 4122056000: [1, 0, 4] },
  };
  const result = jobs(c, data);
  assert.equal(result.coverage, 1);
  assert.equal(result.workers, 12);
  assert.equal(result.median, 100);
  assert.equal(jobs(c, null), null);
  assert.equal(jobs(c, { dongs: {} }), null);
});
test("peer ranks share ties, exclude self and incomplete rows and break ties by code", () => {
  const peer = (code, n) => ({
    code,
    values: { turnover: n, netRate: 0, density: 3, tenure: 2, survival3: 60 },
  });
  const peers = [
    peer("5", 1),
    peer("2", 2),
    peer("3", 2),
    peer("4", 2),
    peer("1", null),
    peer("0", 2),
  ];
  assert.deepEqual(
    similarRegions({ peers }, "2").map((r) => r.code),
    ["0", "3", "4"],
  );
  assert.deepEqual(similarRegions({ peers }, "1"), []);
});
test("shared vertex does not qualify as a shared border", () => {
  const square = (x, y) => ({
    type: "Polygon",
    coordinates: [
      [
        [x, y],
        [x + 1, y],
        [x + 1, y + 1],
        [x, y + 1],
        [x, y],
      ],
    ],
  });
  const keys = new Set();
  edges(square(0, 0), (key) => {
    keys.add(key);
    return false;
  });
  assert.equal(
    edges(square(1, 0), (key) => keys.has(key)),
    true,
  );
  assert.equal(
    edges(square(1, 1), (key) => keys.has(key)),
    false,
  );
});
