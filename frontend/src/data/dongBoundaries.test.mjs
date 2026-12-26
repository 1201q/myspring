import assert from "node:assert/strict";
import test from "node:test";
import { loadDongBoundaries } from "./dongBoundaries.ts";

const data = { type: "FeatureCollection", features: [{
  geometry: { type: "Polygon" }, properties: { code: "11", fullName: "서울" },
}] };
test("동시 소비자 중 하나가 취소해도 나머지는 같은 경계를 받고 재사용한다", async (t) => {
  const response = Promise.withResolvers();
  const fetch = t.mock.method(globalThis, "fetch", () => response.promise);
  const a = new AbortController(), b = new AbortController();
  const first = loadDongBoundaries("seoul", a.signal);
  const second = loadDongBoundaries("seoul", b.signal);
  a.abort();
  await assert.rejects(first, { name: "AbortError" });
  assert.equal(fetch.mock.calls[0].arguments[1].signal.aborted, false);
  response.resolve(Response.json(data));
  assert.equal(await second, await loadDongBoundaries("seoul", b.signal));
  assert.equal(fetch.mock.callCount(), 1);
});

test("마지막 소비자는 네트워크를 취소하고 실패한 응답은 캐시하지 않는다", async (t) => {
  let n = 0;
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json(++n < 3 ? {} : data));
  const a = new AbortController();
  const first = loadDongBoundaries("busan", a.signal);
  a.abort();
  await assert.rejects(first, { name: "AbortError" });
  assert.equal(fetch.mock.calls[0].arguments[1].signal.aborted, true);
  const b = new AbortController();
  await assert.rejects(loadDongBoundaries("busan", b.signal), /형식/);
  assert.deepEqual(await loadDongBoundaries("busan", b.signal), data);
});
