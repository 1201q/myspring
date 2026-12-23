import assert from "node:assert/strict";
import { test } from "node:test";
import {
  activitySeries,
  buildAnnualFlowSeries,
  formatMonth,
  monthIndex,
} from "./playbackSeries.ts";

test("formats month indices as YYYY.MM and round-trips", () => {
  assert.equal(formatMonth(0), "1990.01");
  assert.equal(formatMonth(monthIndex(2024, 3)), "2024.03");
  assert.equal(formatMonth(monthIndex(2026, 12)), "2026.12");
});

test("bins openings and closings of the selected categories", () => {
  // 2 categories, 4 months: per month [open c0, open c1, close c0, close c1]
  const manifest = {
    minMonth: 10,
    maxMonth: 13,
    categories: [{}, {}],
    monthlyCounts: [1, 10, 2, 20, 3, 30, 4, 40, 5, 50, 6, 60, 7, 70, 8, 80],
  };
  const both = activitySeries(manifest, [0, 1], 3);
  assert.deepEqual(both.opens, [1 + 10 + 3 + 30 + 5 + 50, 7 + 70]);
  assert.deepEqual(both.closes, [2 + 20 + 4 + 40 + 6 + 60, 8 + 80]);
  assert.equal(both.max, 132);
  assert.equal(both.start, 10);
  const one = activitySeries(manifest, [0], 2);
  assert.deepEqual(one.opens, [4, 12]);
  assert.deepEqual(one.closes, [6, 14]);
  assert.deepEqual(activitySeries(manifest, [], 3).opens, [0, 0]);
});

test("buildAnnualFlowSeries aggregates full 12-month years and separates partial trailing year", () => {
  // 2 full years (1990, 1991) + 3 months of 1992, 1 category
  const totalMonths = 27;
  const monthlyCounts = [];
  for (let m = 0; m < totalMonths; m++) {
    const yr = Math.floor(m / 12);
    monthlyCounts.push(yr + 1, yr + 2); // open = yr+1, close = yr+2
  }
  const res = buildAnnualFlowSeries(monthlyCounts, 0, totalMonths - 1, 1, [0]);
  assert.ok(res);
  assert.equal(res.years.length, 2);
  assert.deepEqual(res.years[0], { year: 1990, open: 12, close: 24, months: 12 });
  assert.deepEqual(res.years[1], { year: 1991, open: 24, close: 36, months: 12 });
  assert.deepEqual(res.partial, { year: 1992, open: 9, close: 12, months: 3 });
  assert.equal(res.maxValue, 36);
});
