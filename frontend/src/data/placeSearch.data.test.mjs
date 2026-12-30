import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { parsePlaceSearchIndex, searchPlaces, toChoseong } from "./placeSearch.ts";

const raw = JSON.parse(
  await readFile(new URL("../../public/data/place-search-index-20261001.json", import.meta.url), "utf8"),
);
const index = parsePlaceSearchIndex(raw);

test("index covers all 16 regions, sigungu, and nationwide dongs", () => {
  const regions = index.items.filter((i) => i.kind === "region");
  const areas = index.items.filter((i) => i.kind === "area");
  const dongs = index.items.filter((i) => i.kind === "dong");
  assert.equal(regions.length, 16);
  assert.ok(areas.length >= 250);
  assert.ok(dongs.length >= 3500);
});

test("exact region and sigungu queries rank region/area before child dongs", () => {
  const seoul = searchPlaces(index, "서울");
  assert.equal(seoul[0]?.kind, "region");
  assert.equal(seoul[0]?.regionId, "seoul");

  const gangnam = searchPlaces(index, "강남구", { currentRegionId: "busan" });
  assert.equal(gangnam[0]?.kind, "area");
  assert.equal(gangnam[0]?.regionId, "seoul");
  assert.equal(gangnam[0]?.name, "강남구");

  const haeundae = searchPlaces(index, "해운대구", { currentRegionId: "seoul" });
  assert.equal(haeundae[0]?.kind, "area");
  assert.equal(haeundae[0]?.regionId, "busan");
});

test("multi-token and whitespace-agnostic queries match 일반구 and dongs", () => {
  const suwon = searchPlaces(index, "수원 장안 정자1");
  assert.equal(suwon[0]?.kind, "dong");
  assert.equal(suwon[0]?.regionId, "gyeonggi");
  assert.equal(suwon[0]?.name, "정자1동");
  assert.equal(suwon[0]?.subLabel, "경기도 수원시 장안구");

  const spaced = searchPlaces(index, "수원시 장안구");
  assert.equal(spaced[0]?.kind, "area");
  assert.equal(spaced[0]?.name, "수원시 장안구");
});

test("duplicate dong names prioritize currentRegionId while including other regions", () => {
  const fromBusan = searchPlaces(index, "중앙동", { currentRegionId: "busan" });
  assert.equal(fromBusan[0]?.regionId, "busan");
  assert.ok(fromBusan.some((item) => item.regionId !== "busan"));

  const fromGyeonggi = searchPlaces(index, "중앙동", { currentRegionId: "gyeonggi" });
  assert.equal(fromGyeonggi[0]?.regionId, "gyeonggi");
});

test("choseong search matches regions, areas, and dongs", () => {
  assert.equal(toChoseong("청운효자동"), "ㅊㅇㅎㅈㄷ");
  const matches = searchPlaces(index, "ㅊㅇㅎㅈ", { currentRegionId: "seoul" });
  assert.equal(matches[0]?.kind, "dong");
  assert.equal(matches[0]?.name, "청운효자동");

  const mixed = searchPlaces(index, "부산 ㅎㅇㄷ");
  assert.ok(mixed.some((item) => item.regionId === "busan" && item.name === "해운대구"));
});
