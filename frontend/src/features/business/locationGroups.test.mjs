import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSamePosIndex } from "../../data/decodePlayback.ts";
import { findLocationAt, findLocationByIndex, groupLocations, locationKey } from "./locationGroups.ts";
const points = (rows) => ({
  length: rows.length,
  pos: new Float32Array(rows.flatMap((r) => r.slice(0, 2))),
  month: new Float32Array(rows.map((r) => r[2])),
  cat: new Float32Array(rows.map((r) => r[3])),
  ids: new Uint32Array(rows.map((r) => r[4])),
});
test("groups identical rendered coordinates and deduplicates open/close records", () => {
  const open = points([
    [127, 37, 10, 0, 2],
    [127, 37, 11, 1, 1],
    [127.01, 37, 11, 0, 3],
  ]);
  const close = points([[127, 37, 12, 0, 2]]);
  const groups = groupLocations([open, close], 10, 12, [0, 1]);
  assert.equal(groups.size, 2);
  assert.deepEqual(groups.get(locationKey(127, 37)).ids, [1, 2]);
  assert.deepEqual(groups.get(locationKey(open.pos[4], open.pos[5])).ids, [3]);
});
test("counts only records matching inclusive month and category filters", () => {
  const data = points([
    [127, 37, 9, 0, 1],
    [127, 37, 10, 0, 2],
    [127, 37, 12, 0, 3],
    [127, 37, 13, 0, 4],
    [127, 37, 11, 1, 5],
  ]);
  assert.deepEqual(groupLocations([data], 10, 12, [0]).get(locationKey(127, 37)).ids, [2, 3]);
  assert.equal(groupLocations([data], 10, 12, []).size, 0);
});
test("keeps only points inside the selected 시군구 when area flags are given", () => {
  const open = points([
    [127, 37, 10, 0, 1],
    [127, 37, 10, 0, 2],
  ]);
  const close = points([[127, 37, 10, 0, 3]]);
  const groups = groupLocations(
    [open, close],
    10,
    12,
    [0],
    [Float32Array.from([1, 0]), Float32Array.from([1])],
  );
  assert.deepEqual(groups.get(locationKey(127, 37)).ids, [1, 3]);
  assert.equal(
    groupLocations([open, close], 10, 12, [0], [new Float32Array(2), new Float32Array(1)]).size,
    0,
  );
});

test("개업·폐업 토글을 위치별 업체 목록에 적용하고 원래 구역 필터 인덱스를 유지한다", () => {
  const open = points([[127, 37, 1, 0, 10]]);
  const close = points([
    [127, 37, 1, 0, 20],
    [127, 37, 1, 0, 30],
  ]);
  const ids = (visible) =>
    groupLocations(
      [open, close],
      1,
      1,
      [0],
      [new Float32Array([1]), new Float32Array([0, 1])],
      visible,
    ).get(locationKey(127, 37))?.ids ?? [];
  assert.deepEqual(ids([true, true]), [10, 30]);
  assert.deepEqual(ids([true, false]), [10]);
  assert.deepEqual(ids([false, true]), [30]);
  assert.deepEqual(ids([false, false]), []);
});

test("findLocationAt matches groupLocations across filters and deduplicates open/close records", () => {
  const open = points([
    [127, 37, 10, 0, 2],
    [127, 37, 11, 1, 1],
    [127.01, 37, 11, 0, 3],
  ]);
  const close = points([
    [127, 37, 12, 0, 2],
    [127, 37, 12, 0, 4],
  ]);
  const area = [Float32Array.from([1, 1, 1]), Float32Array.from([1, 0])];
  const full = groupLocations([open, close], 10, 12, [0, 1], area, [true, true]);
  assert.deepEqual(
    findLocationAt([open, close], 127, 37, 10, 12, [0, 1], area, [true, true]),
    full.get(locationKey(127, 37)),
  );
  assert.equal(
    findLocationAt([open, close], 127, 37, 10, 12, [0, 1], area, [false, false]),
    undefined,
  );
  assert.equal(findLocationAt([open, close], 128, 38, 10, 12, [0, 1], area, [true, true]), undefined);
});

test("findLocationByIndex uses samePosNext circular list and matches findLocationAt", () => {
  const open = points([
    [127, 37, 10, 0, 2],
    [127, 37, 11, 1, 1],
    [127.01, 37, 11, 0, 3],
  ]);
  const close = points([
    [127, 37, 12, 0, 2],
    [127, 37, 12, 0, 4],
    [127.02, 37.02, 12, 0, 5],
  ]);
  const samePosNext = buildSamePosIndex(open, close);
  const area = [Float32Array.from([1, 1, 1]), Float32Array.from([1, 0, 1])];
  const expectedAt127 = findLocationAt([open, close], 127, 37, 10, 12, [0, 1], area, [true, true]);

  // Starting from either open or close index at (127, 37) returns the exact same group.
  assert.deepEqual(
    findLocationByIndex([open, close], samePosNext, 0, 10, 12, [0, 1], area, [true, true]),
    expectedAt127,
  );
  assert.deepEqual(
    findLocationByIndex([open, close], samePosNext, open.length, 10, 12, [0, 1], area, [true, true]),
    expectedAt127,
  );
  // Singleton point in close only.
  assert.deepEqual(
    findLocationByIndex(
      [open, close],
      samePosNext,
      open.length + 2,
      10,
      12,
      [0, 1],
      area,
      [true, true],
    ),
    findLocationAt([open, close], close.pos[4], close.pos[5], 10, 12, [0, 1], area, [true, true]),
  );
  // Respects kind visibility and bounds checks.
  assert.deepEqual(
    findLocationByIndex([open, close], samePosNext, 0, 10, 12, [0, 1], area, [false, true]),
    findLocationAt([open, close], 127, 37, 10, 12, [0, 1], area, [false, true]),
  );
  assert.equal(
    findLocationByIndex([open, close], samePosNext, 0, 10, 12, [0, 1], area, [false, false]),
    undefined,
  );
  assert.equal(
    findLocationByIndex([open, close], samePosNext, -1, 10, 12, [0, 1], area, [true, true]),
    undefined,
  );
  assert.equal(
    findLocationByIndex([open, close], samePosNext, samePosNext.length, 10, 12, [0, 1], area, [
      true,
      true,
    ]),
    undefined,
  );
});

test("groupLocations respects optional viewport bounds for zoom>=15 overlap badges", () => {
  const open = points([
    [127.0, 37.5, 10, 0, 1],
    [127.0, 37.5, 11, 0, 2],
    [128.0, 36.0, 10, 0, 3],
    [128.0, 36.0, 11, 0, 4],
  ]);
  const scoped = groupLocations([open], 10, 12, [0], null, [true], [126.9, 37.4, 127.1, 37.6]);
  assert.equal(scoped.size, 1);
  assert.deepEqual(scoped.get(locationKey(127.0, 37.5)).ids, [1, 2]);
});
