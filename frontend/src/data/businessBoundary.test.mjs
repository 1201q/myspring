import assert from "node:assert/strict";
import { test } from "node:test";
import { searchBusinesses } from "./business.ts";

const boundary = {
  id: "11110",
  geometry: {
    type: "Polygon",
    coordinates: [
      [[126, 37], [128, 37], [126, 39], [126, 37]],
      [[126.2, 37.2], [126.4, 37.2], [126.2, 37.4], [126.2, 37.2]],
    ],
  },
};
const outside = { id: 1, longitude: 127.9, latitude: 38.9 };
const hole = { id: 2, longitude: 126.25, latitude: 37.25 };
const inside = { id: 3, longitude: 126.5, latitude: 37.5 };
const query = { q: "약국", bbox: [126, 37, 128, 39], limit: 2, boundary };

test("경계 밖과 구멍을 제외하고 다음 커서에서 같은 페이지 크기로 채운다", async (t) => {
  const calls = [];
  const pages = [[outside, hole], [inside, outside], [{ ...inside, id: 4 }]];
  t.mock.method(globalThis, "fetch", async (url) => {
    const qs = new URL(url, "http://localhost").searchParams;
    calls.push([qs.get("cursor"), qs.get("limit")]);
    return Response.json({ items: pages.shift(), hasMore: true, nextCursor: String(calls.length) });
  });
  const result = await searchBusinesses(query);
  assert.deepEqual(result.items.map((item) => item.id), [3, 4]);
  assert.deepEqual(calls, [[null, "2"], ["1", "2"], ["2", "2"]]);
  assert.equal(result.nextCursor, "3");
});

test("희소한 영역은 자동 요청 횟수를 제한하고 전국 검색은 필터링하지 않는다", async (t) => {
  let count = 0;
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ items: [outside], hasMore: true, nextCursor: String(++count) }));
  const page = await searchBusinesses(query);
  assert.equal(count, 4);
  assert.deepEqual(page.items, []);
  assert.equal(page.nextCursor, "4");
  assert.equal(page.hasMore, true);
  assert.deepEqual((await searchBusinesses({ q: "약국" })).items, [outside]);
  assert.equal(count, 5);
});
