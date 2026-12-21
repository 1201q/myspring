import assert from "node:assert/strict";
import test from "node:test";
import { planDelayedLoading } from "./useDelayedLoading.ts";

test("delays showing loading UI by 300ms when hidden", () => {
  assert.deepEqual(
    planDelayedLoading({ visible: false, shownAt: null }, true, 1000),
    { action: "schedule-show", waitMs: 300 },
  );
  // Fast completion before shown does nothing
  assert.deepEqual(
    planDelayedLoading({ visible: false, shownAt: null }, false, 1150),
    { action: "none" },
  );
});

test("holds visible loading UI for remaining time up to 400ms minimum", () => {
  // Shown at t=1300, loading ends at t=1450 -> 250ms remaining
  assert.deepEqual(
    planDelayedLoading({ visible: true, shownAt: 1300 }, false, 1450),
    { action: "schedule-hide", waitMs: 250 },
  );
  // Loading still active while visible -> no-op
  assert.deepEqual(
    planDelayedLoading({ visible: true, shownAt: 1300 }, true, 1450),
    { action: "none" },
  );
});

test("hides immediately once 400ms minimum hold has elapsed", () => {
  assert.deepEqual(
    planDelayedLoading({ visible: true, shownAt: 1300 }, false, 1700),
    { action: "hide-now" },
  );
  assert.deepEqual(
    planDelayedLoading({ visible: true, shownAt: 1300 }, false, 2000),
    { action: "hide-now" },
  );
});
