import { test } from "node:test";
import assert from "node:assert/strict";
import { populationColor, populationValue } from "./population.ts";
import { MAP_PALETTE } from "../../lib/theme.ts";

const row = {
  population: 100,
  households: 60,
  ages: [5, 10, 20, 25, 10, 10, 8, 5, 4, 2, 1],
  householdSizes: [30, 15, 8, 5, 2],
};
test("age shares, single-household share, zero denominators and missing previous months retain their distinct meaning", () => {
  assert.equal(populationValue(row, null, "singleHousehold"), 50);
  assert.equal(
    populationValue(
      { ...row, households: 0, householdSizes: [0, 0, 0, 0, 0] },
      null,
      "singleHousehold",
    ),
    null,
  );
  assert.equal(
    populationValue(
      { ...row, householdSizes: null, householdSizeConflict: true },
      null,
      "singleHousehold",
    ),
    null,
  );
  assert.equal(populationValue(row, null, "young"), 45);
  assert.equal(populationValue(row, null, "senior"), 20);
  assert.equal(populationValue(row, null, "change"), null);
  assert.equal(populationValue(row, { ...row, population: 105 }, "change"), -5);
  assert.equal(populationValue(null, row, "population"), null);
  assert.equal(populationValue({ ...row, population: 0 }, null, "young"), null);
  assert.equal(populationValue({ ...row, population: 0 }, null, "population"), 0);
  assert.equal(populationValue({ ...row, ages: null, ageConflict: true }, null, "young"), null);
  assert.equal(populationValue({ ...row, ages: null, ageConflict: true }, null, "population"), 100);
  assert.equal(
    populationValue({ ...row, households: null, populationSource: "age" }, row, "change"),
    null,
  );
  assert.notDeepEqual(
    populationColor(null, 1, "population", MAP_PALETTE.dark),
    populationColor(0, 1, "population", MAP_PALETTE.dark),
  );
});
test("population fills use the stat ramp, never open/close colours", () => {
  for (const palette of Object.values(MAP_PALETTE)) {
    const rgb = (c) => c.slice(0, 3).join(",");
    const banned = new Set(
      [palette.open, palette.close, ...palette.dong.filter((_, i) => i !== 3)].map(rgb),
    );
    assert.deepEqual(populationColor(0, 100, "population", palette).slice(0, 3), palette.stat[0]);
    assert.deepEqual(populationColor(100, 100, "population", palette).slice(0, 3), palette.stat[4]);
    assert.deepEqual(populationColor(50, 100, "households", palette).slice(0, 3), palette.stat[2]);
    assert.deepEqual(
      populationColor(-100, 100, "change", palette).slice(0, 3),
      palette.statDown[2],
    );
    assert.deepEqual(populationColor(-10, 100, "change", palette).slice(0, 3), palette.statDown[0]);
    assert.deepEqual(populationColor(0, 100, "change", palette).slice(0, 3), palette.dong[3]);
    assert.deepEqual(populationColor(100, 100, "change", palette).slice(0, 3), palette.stat[4]);
    for (const metric of ["population", "change"])
      for (const value of [-100, -50, 0, 30, 70, 100])
        assert.ok(
          !banned.has(rgb(populationColor(value, 100, metric, palette))),
          `${metric} ${value}`,
        );
  }
});
