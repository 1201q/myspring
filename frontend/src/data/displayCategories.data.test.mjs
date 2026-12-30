import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { DISPLAY_CATEGORIES, displayCategoryForLeaf } from "./displayCategories.ts";

test("DISPLAY_CATEGORIES cleanly partitions all 30 published leaf categories without gaps or overlaps", async () => {
  const seoul = JSON.parse(
    await readFile(new URL("../../public/data/permit-metrics/seoul.json", import.meta.url)),
  );
  const seen = new Set();
  for (const group of DISPLAY_CATEGORIES) {
    assert.ok(group.leafIds.length > 0, `group ${group.id} must have leaves`);
    for (const leafId of group.leafIds) {
      assert.ok(!seen.has(leafId), `duplicate leaf mapping: ${leafId}`);
      seen.add(leafId);
    }
  }
  assert.equal(seen.size, seoul.leaves.length, "leaf count must match published 30 leaves");
  for (const leaf of seoul.leaves) {
    assert.ok(seen.has(leaf.id), `missing leaf in DISPLAY_CATEGORIES: ${leaf.id}`);
    assert.ok(displayCategoryForLeaf(leaf.id), `lookup failed for ${leaf.id}`);
  }
});
