import assert from "node:assert/strict";
import { test } from "node:test";
import { act, createElement, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { usePlaybackData } from "./usePlaybackData.ts";
import { useAreaCounts } from "./useAreaCounts.ts";

// The probe renders no DOM nodes. React still runs real effects, cleanup and updates.
function mountHook(t, useValue) {
  globalThis.window = { location: { origin: "http://localhost" }, HTMLIFrameElement: class {} };
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const root = createRoot(
    Object.assign(new EventTarget(), {
      nodeType: 1,
      tagName: "DIV",
      ownerDocument: new EventTarget(),
    }),
  );
  t.after(async () => {
    await act(() => root.unmount());
    delete globalThis.window;
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  });
  let current;
  function Probe(props) {
    const value = useValue(props);
    useEffect(() => {
      current = value;
    }, [value]);
    return null;
  }
  return async (props) => {
    await act(async () => root.render(createElement(Probe, props)));
    return current;
  };
}

const base = "/api/v1/map/playback/national/seoul/";
const manifest = {
  regionId: "seoul",
  binaryUrl: base + "events.bin",
  recentBinaryUrl: base + "events-recent.bin",
  count: 2,
  recentCount: 1,
  minMonth: 0,
  recentMinMonth: 2,
  maxMonth: 3,
  completeThroughMonth: 3,
  recordBytes: 16,
  monthBase: 1990,
  categories: [{ code: 0, id: "pharmacies", name: "약국" }],
  monthlyCounts: [1, 0, 0, 0, 1, 0, 0, 0],
};

test("전체 기간 실패 후 다시 조회하면 최근 자료와 선택 월을 유지하며 전체 파일만 재요청한다", async (t) => {
  const bytes = new Uint8Array(32);
  new DataView(bytes.buffer).setInt16(16 + 8, 2, true);
  const requests = [];
  const retryResponse = Promise.withResolvers();
  t.mock.method(globalThis, "fetch", async (url) => {
    const path = new URL(url, "http://localhost").pathname;
    requests.push(path);
    if (path.endsWith("/regions"))
      return Response.json({ regions: [{ id: "seoul", name: "서울", bbox: [126, 37, 128, 38] }] });
    if (path.endsWith(".geojson"))
      return Response.json({
        type: "FeatureCollection",
        features: [
          {
            geometry: { type: "MultiPolygon" },
            properties: { id: "seoul", name: "서울", code: "11110" },
          },
        ],
      });
    if (path.endsWith("/manifest.json")) return Response.json(manifest);
    if (path === manifest.recentBinaryUrl) return new Response(bytes.subarray(16));
    if (path === manifest.binaryUrl)
      return requests.filter((p) => p === path).length === 1
        ? new Response(null, { status: 503 })
        : retryResponse.promise;
    throw new Error(path);
  });
  const render = mountHook(t, () => usePlaybackData());
  const recent = await render();
  assert.equal(recent.data.tier, "recent");
  await act(async () => {
    recent.setMonth(0);
    recent.ensureFullHistory();
  });
  const failed = await render();
  assert.ok(failed.error);
  assert.equal(failed.upgrading, false);
  const beforeRetry = requests.length;
  await act(async () => failed.retry());
  const pending = await render();
  assert.deepEqual(requests.slice(beforeRetry), [manifest.binaryUrl]);
  assert.equal(pending.error, "");
  assert.equal(pending.upgrading, true);
  assert.equal(pending.data, recent.data);
  await act(async () => retryResponse.resolve(new Response(bytes)));
  const full = await render();
  assert.equal(full.data.tier, "full");
  assert.equal(full.currentMonth, 0);
  assert.equal(full.upgrading, false);
  assert.equal(full.data.open.length, 2);
  assert.deepEqual(requests.slice(beforeRetry), [manifest.binaryUrl]);
});

test("미수신 기간과 지역 배정 대기는 실제 0건과 구분하고 전체 자료 도착 후 과거 집계를 복원한다", async (t) => {
  const area = { properties: { kind: "sgg", code: "11110" } };
  const code = "1111051500";
  const boundaries = { features: [{ properties: { code } }] };
  const render = mountHook(t, ({ from, scope, full, assigning }) => {
    const month = full ? [0, 2] : [2];
    const data = {
      manifest,
      tier: full ? "full" : "recent",
      loadedMinMonth: full ? 0 : 2,
      open: { length: month.length, month, cat: month.map(() => 0) },
      close: { length: 0 },
    };
    const assignments = assigning ? null : [new Int32Array(month.length), new Int32Array()];
    return useAreaCounts(
      data,
      scope === "region" ? null : area,
      { boundaries, assignments },
      true,
      from,
      scope === "dong" ? code : null,
    );
  });
  for (const scope of ["region", "area", "dong"]) {
    const partial = await render({ scope, from: 1 });
    assert.equal(partial.historyPending, true);
    assert.equal(partial.monthlyCounts, null);
    const recent = await render({ scope, from: 2 });
    assert.equal(recent.monthlyCounts[4], 1);
    assert.equal(recent.monthlyCounts[6], 0);
    if (scope !== "region") {
      const assigning = await render({ scope, from: 0, full: true, assigning: true });
      assert.equal(assigning.areaPending, true);
      assert.equal(assigning.monthlyCounts, null);
    }
    const ready = await render({ scope, from: 0, full: true });
    assert.equal(ready.historyPending, false);
    assert.deepEqual(ready.monthlyCounts, manifest.monthlyCounts);
  }
});

test("한시 포함 또는 하위 지역 배정 대기 중 시도 전체 이벤트를 순회하지 않는다", async (t) => {
  let reads = 0;
  const data = {
    manifest, tier: "full", loadedMinMonth: 0,
    get open() {
      reads++;
      return { length: 2, month: [0, 2], cat: [0, 0], temp: [1, 0] };
    },
    close: { length: 0 },
  };
  const render = mountHook(t, ({ include, dong }) =>
    useAreaCounts(data, null, { boundaries: null, assignments: null }, include, 0, dong));
  assert.equal((await render({ include: true })).monthlyCounts, manifest.monthlyCounts);
  assert.equal((await render({ include: false, dong: "1111051500" })).areaPending, true);
  assert.equal(reads, 0);
  assert.deepEqual((await render({ include: false })).monthlyCounts, [0, 0, 0, 0, 1, 0, 0, 0]);
  assert.equal(reads, 1);
});
