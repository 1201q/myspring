import assert from "node:assert/strict";
import { test } from "node:test";
import { act } from "react";
import { createServer } from "vite";
import { mountHook } from "../../lib/mountHook.mjs";

test("추가 페이지 실패 후 자동 로드를 멈추고 수동 재시도 및 취소를 지원한다", async (t) => {
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => server.close());
  const { useBusinessSearch } = await server.ssrLoadModule(
    "/src/features/business/useBusinessSearch.ts",
  );
  const calls = [];
  let pendingSignal;
  t.mock.method(globalThis, "fetch", async (url, { signal }) => {
    calls.push(new URL(url, "http://localhost").searchParams.get("cursor"));
    if (calls.length === 2) return new Response(null, { status: 500 });
    if (calls.length === 4) {
      pendingSignal = signal;
      return new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
    }
    return Response.json({ items: [{ id: calls.length }], hasMore: true, nextCursor: String(calls.length) });
  });
  const render = mountHook(t, ({ enabled = true }) =>
    useBusinessSearch({ enabled, query: "약국", bbox: null, includeClosed: false }));
  await render();
  await act(async () => new Promise((resolve) => setTimeout(resolve, 300)));
  const first = await render();
  await act(async () => {
    first.loadMore();
    first.loadMore();
  });
  const failed = await render();
  assert.equal(failed.loadMore, undefined);
  assert.deepEqual(failed.items, [{ id: 1 }]);
  await act(async () => failed.retryMore());
  const next = await render();
  assert.deepEqual(calls, [null, "1", "1"]);
  assert.deepEqual(next.items, [{ id: 1 }, { id: 3 }]);
  await act(async () => next.loadMore());
  await render({ enabled: false });
  assert.equal(pendingSignal.aborted, true);
});
