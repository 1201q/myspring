import assert from "node:assert/strict";
import { test } from "node:test";
import { monthIndex } from "../playback/playbackSeries.ts";
import { playbackQuarter, QUARTERS } from "./playbackQuarter.ts";

test("does not show a future survey before the first observation", () => {
  assert.equal(playbackQuarter(null), null);
  assert.equal(playbackQuarter(monthIndex(2018, 12)), null);
});

test("each playback month selects its calendar quarter across survey revisions", () => {
  for (let month = monthIndex(2019, 1); month <= monthIndex(2026, 6); month++) {
    const { index, latest } = playbackQuarter(month);
    assert.equal(latest, false);
    const year = 1990 + Math.floor(month / 12);
    assert.equal(QUARTERS[index].id, `${year}q${1 + Math.floor((month % 12) / 3)}`);
  }
  const june = playbackQuarter(monthIndex(2024, 6));
  const july = playbackQuarter(monthIndex(2024, 7));
  assert.notEqual(QUARTERS[june.index].period, QUARTERS[july.index].period);
});

test("labels the latest available survey when playback runs past it", () => {
  const { index, latest } = playbackQuarter(QUARTERS.at(-1).start + 3);
  assert.equal(index, QUARTERS.length - 1);
  assert.equal(latest, true);
});
