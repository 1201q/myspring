import assert from "node:assert/strict";
import test from "node:test";
import {
  formatSgisValue,
  jobRatioClass,
  jobRatioLabel,
  jobRatioValue,
  sgisColors,
} from "./sgisGrid.ts";
import { MAP_PALETTE } from "../../lib/theme.ts";

test("jobRatioValue separates office-only, residential-only, balanced, and suppressed cells", () => {
  assert.equal(jobRatioValue(null, null), null);
  assert.equal(jobRatioValue(0, 0), null);
  assert.equal(jobRatioValue(0, null), null);
  assert.equal(jobRatioValue(120, 0), Infinity);
  assert.equal(jobRatioValue(120, null), Infinity);
  assert.equal(jobRatioValue(0, 120), 0);
  assert.equal(jobRatioValue(null, 120), 0);
  assert.equal(jobRatioValue(200, 100), 2);
});

test("jobRatioClass and labels map the 7 diverging bands cleanly", () => {
  assert.equal(jobRatioClass(0), 0);
  assert.equal(jobRatioClass(0.24), 0);
  assert.equal(jobRatioClass(0.25), 1);
  assert.equal(jobRatioClass(0.5), 2);
  assert.equal(jobRatioClass(1.0), 3);
  assert.equal(jobRatioClass(1.5), 4);
  assert.equal(jobRatioClass(3.0), 5);
  assert.equal(jobRatioClass(5.0), 6);
  assert.equal(jobRatioClass(Infinity), 6);
  assert.equal(jobRatioLabel(Infinity), "업무 전용");
  assert.equal(jobRatioLabel(0), "주거 전용");
  assert.equal(jobRatioLabel(1.0), "직주 균형");
  assert.equal(formatSgisValue(Infinity, "jobRatio"), "업무 전용");
  assert.equal(formatSgisValue(2.456, "jobRatio"), "2.46배");
  assert.equal(formatSgisValue(0, "workers"), "비공개(소수)");
  assert.equal(formatSgisValue(15, "businesses"), "15개");
});

test("sgisColors returns 7 diverging classes for jobRatio and 6 stat classes for level metrics", () => {
  for (const palette of Object.values(MAP_PALETTE)) {
    assert.equal(sgisColors("jobRatio", 1000, palette).length, 7);
    assert.equal(sgisColors("workers", 1000, palette).length, 6);
    assert.equal(sgisColors("businesses", 100, palette).length, 6);
    assert.equal(sgisColors("population", 500, palette).length, 6);
  }
});
