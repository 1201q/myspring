import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import {
  DISPLAY_CATEGORIES,
  displayCategoryForLeaf,
  matchesDisplayCategoryQuery,
  resolveManifestCodes,
} from "./displayCategories.ts";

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

test("cafe_dessert, fastfood, western, chicken_hof, and pub resolve cleanly across permit categories", () => {
  assert.equal(displayCategoryForLeaf("rest_cafes_coffee")?.id, "cafe_dessert");
  assert.equal(displayCategoryForLeaf("rest_cafes_dessert")?.id, "cafe_dessert");
  assert.equal(displayCategoryForLeaf("rest_cafes_dabang")?.id, "cafe_dessert");
  assert.equal(displayCategoryForLeaf("general_restaurants_cafe")?.id, "cafe_dessert");
  assert.equal(displayCategoryForLeaf("bakeries")?.id, "cafe_dessert");

  assert.equal(displayCategoryForLeaf("general_restaurants_western")?.id, "western");
  assert.equal(displayCategoryForLeaf("general_restaurants_fastfood")?.id, "fastfood");
  assert.equal(displayCategoryForLeaf("rest_cafes_fastfood")?.id, "fastfood");
  assert.equal(displayCategoryForLeaf("general_restaurants_chicken_hof")?.id, "chicken_hof");
  assert.equal(displayCategoryForLeaf("general_restaurants_pub")?.id, "pub");

  const manifestCats = [
    { code: 0, id: "general_restaurants_korean", parentId: "general_restaurants" },
    { code: 5, id: "general_restaurants_fastfood", parentId: "general_restaurants" },
    { code: 8, id: "general_restaurants_cafe", parentId: "general_restaurants" },
    { code: 10, id: "rest_cafes_coffee", parentId: "rest_cafes" },
    { code: 11, id: "rest_cafes_dessert", parentId: "rest_cafes" },
    { code: 12, id: "rest_cafes_dabang", parentId: "rest_cafes" },
    { code: 13, id: "rest_cafes_fastfood", parentId: "rest_cafes" },
    { code: 17, id: "bakeries" },
  ];
  assert.deepEqual(resolveManifestCodes(manifestCats, "cafe_dessert"), [8, 10, 11, 12, 17]);
  assert.deepEqual(resolveManifestCodes(manifestCats, "fastfood"), [5, 13]);
});

test("other food groups are excluded from rank and keyword search matches aliases", () => {
  const excluded = DISPLAY_CATEGORIES.filter((c) => c.excludeFromRank).map((c) => c.id);
  assert.deepEqual(excluded, ["general_restaurants_other", "rest_cafes_other"]);

  const cafe = DISPLAY_CATEGORIES.find((c) => c.id === "cafe_dessert");
  const fastfood = DISPLAY_CATEGORIES.find((c) => c.id === "fastfood");
  const pub = DISPLAY_CATEGORIES.find((c) => c.id === "pub");
  assert.ok(matchesDisplayCategoryQuery(cafe, "아이스크림"));
  assert.ok(matchesDisplayCategoryQuery(cafe, "다방"));
  assert.ok(matchesDisplayCategoryQuery(fastfood, "햄버거"));
  assert.ok(matchesDisplayCategoryQuery(pub, "소주방"));
});
