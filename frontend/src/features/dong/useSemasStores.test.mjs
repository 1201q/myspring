import assert from "node:assert/strict";
import test from "node:test";
import { act } from "react";
import { mountHook } from "../../lib/mountHook.mjs";
import { useSemasStores } from "./useSemasStores.ts";

test("상가 자료 오류와 경계 버전 차이를 구분하고 재시도로 복구한다", async (t) => {
  const boundaries = { features: [{ properties: { code: "11", boundaryVersion: "v2" } }] };
  let attempt = 0;
  t.mock.method(globalThis, "fetch", async () => {
    if (++attempt === 1) return new Response(null, { status: 503 });
    return Response.json({
      regionId: "seoul", version: 1, asOfMonth: "2026-09", majors: Array(10).fill({}),
      boundaryVersion: attempt === 2 ? "v1" : "v2", dongs: { "11": {} },
    });
  });
  const render = mountHook(t, () => useSemasStores(true, "seoul", boundaries));
  const failed = await render();
  assert.ok(failed.error);
  assert.equal(failed.loading, false);
  await act(async () => failed.retry());
  const mismatch = await render();
  assert.match(mismatch.error, /경계/);
  assert.equal(mismatch.data, null);
  await act(async () => mismatch.retry());
  const ready = await render();
  assert.equal(ready.error, "");
  assert.equal(ready.data.boundaryVersion, "v2");
  assert.equal(attempt, 3);
});
