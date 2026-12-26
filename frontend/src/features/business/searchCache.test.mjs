import assert from "node:assert/strict";
import { test } from "node:test";
import { act } from "react";
import { createServer } from "vite";
import { mountHook } from "../../lib/mountHook.mjs";

test("재시도 후에도 캐시를 사용하고 지도 이동 후 새 검색만 거리 기준을 바꾼다", async (t) => {
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => server.close());
  const { useBusinessSearch } = await server.ssrLoadModule("/src/features/business/useBusinessSearch.ts");
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    calls.push(new URL(url, "http://localhost").searchParams.get("lng"));
    if (calls.length === 1) return new Response(null, { status: 500 });
    return Response.json({ items: [{ id: calls.length }], hasMore: true, nextCursor: "next" });
  });
  let lng = 127;
  const render = mountHook(t, ({ enabled = true }) =>
    useBusinessSearch({ enabled, query: "카페", bbox: null, includeClosed: false, getMapCenter: () => [lng, 37] }));
  const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 300)));
  await render();
  await settle();
  const failed = await render();
  assert.ok(failed.error);
  await act(async () => failed.retry());
  await settle();
  await render({ enabled: false });
  const cached = await render();
  assert.equal(cached.items[0].id, 2);
  await settle();
  assert.equal(calls.length, 2);
  lng = 128;
  await act(async () => cached.loadMore());
  await render({ enabled: false });
  assert.equal((await render()).loading, true);
  await settle();
  assert.deepEqual(calls, ["127.00000", "127.00000", "127.00000", "128.00000"]);
  assert.equal((await render()).items[0].id, 4);
});
