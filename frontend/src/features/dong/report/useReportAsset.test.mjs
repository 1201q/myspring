import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { act, createElement, useEffect } from "react";
import { createUiSession, createViteTestServer } from "../../../lib/renderUi.mjs";
import { fixture } from "./fixtures.mjs";

const REGION_IDS = [
  "seoul",
  "busan",
  "daegu",
  "incheon",
  "jeonnamgwangju",
  "daejeon",
  "ulsan",
  "sejong",
  "gyeonggi",
  "gangwon",
  "chungbuk",
  "chungnam",
  "jeonbuk",
  "gyeongbuk",
  "gyeongnam",
  "jeju",
];

function makeInput(regionId = "seoul", overrides = {}) {
  const base = fixture(undefined, undefined, regionId, regionId);
  base.metrics.rulesVersion = "2026-12-16.v1";
  base.metrics.boundaryVersion = "20261001";
  return { ...base, ...overrides };
}

function makeBenchmarks(overrides = {}) {
  const regions = Object.fromEntries(
    REGION_IDS.map((id) => [
      id,
      {
        name: id,
        population: 100000,
        work: [1000, 50000, 100000],
        cells: { 0: [1000, 100, 80, 500, 450, 500, 350, 500, 250, 60000, 1000, 10] },
      },
    ]),
  );
  return {
    schemaVersion: 1,
    asOf: "2026-12-09",
    rulesVersion: "2026-12-16.v1",
    boundaryVersion: "20261001",
    populationMonth: "2026-11",
    leafIds: { 0: "general_restaurants_korean" },
    profile: {
      ages: Array(9).fill(1000),
      sizes: Array(5).fill(500),
      agePop: 9000,
      households: 2500,
      ageCount: 16,
      sizeCount: 16,
      total: 16,
    },
    neighbors: { seoul: ["gyeonggi", "incheon"] },
    regions,
    ...overrides,
  };
}

function makeRegionalAsset(regionId = "seoul", scopeLevel = "region", scopeCode = regionId, overrides = {}) {
  const months = Array.from({ length: 121 }, (_, i) => {
    const d = new Date(Date.UTC(2016, 10 + i, 1));
    return d.toISOString().slice(0, 7);
  });
  const history = {
    active: 100,
    stock: Array.from({ length: 121 }, (_, i) => 80 + (i % 10)),
    cohort: [50, 45, 40, 36, 33, 30],
    operating: { bins: [10, 20, 20, 20, 20, 10], median: 48 },
    closed: { bins: [15, 10, 5, 5, 3, 2], median: 22 },
  };
  return {
    schemaVersion: 1,
    asOf: "2026-12-09",
    rulesVersion: "2026-12-16.v1",
    boundaryVersion: "20261001",
    regionId,
    scopeLevel,
    scopeCode,
    months,
    summaries: { "": history },
    transport: {
      months: months.slice(-12),
      daily: Array(12).fill(1000),
      complete: 1,
      total: 1,
    },
    neighbors: [],
    places: Array.from({ length: 4 }, () => ({ date: "2026-10", count: 0, items: [] })),
    ...overrides,
  };
}

let server;
before(async () => {
  server = await createViteTestServer();
});
after(async () => {
  await server?.close();
});

async function mountAssetHook(t) {
  // Isolate the module-level LRU cache per test.
  server.moduleGraph.invalidateAll();
  const { useReportAsset } = await server.ssrLoadModule(
    "/src/features/dong/report/useReportAsset.ts",
  );
  const ui = createUiSession(t);
  let latest;
  function Probe({ input, national, enabled }) {
    const state = useReportAsset(input, national, enabled);
    useEffect(() => {
      latest = state;
    });
    return null;
  }
  return {
    ui,
    latest: () => latest,
    async render(props) {
      await ui.render(createElement(Probe, props));
      return latest;
    },
  };
}

test("useReportAsset은 문자열 /data/report 경로로 요청하고 업종 변경 시 진행 중 요청을 유지한다", async (t) => {
  const deferred = Promise.withResolvers();
  const calls = [];
  t.mock.method(globalThis, "fetch", (url, init) => {
    calls.push({ url, signal: init?.signal });
    return deferred.promise;
  });

  const hook = await mountAssetHook(t);
  const input = makeInput("seoul");
  await hook.render({ input, national: true, enabled: true });

  assert.equal(calls.length, 1);
  assert.equal(typeof calls[0].url, "string", "dataUrl() 치환이 동작하도록 문자열 경로를 넘겨야 한다");
  assert.equal(calls[0].url, "/data/report/2026-12-09/benchmarks.json");
  assert.equal(calls[0].signal.aborted, false);

  // Changing categoryId creates a new input object reference without changing the asset path.
  await hook.render({ input: { ...input, categoryId: "cafe_dessert" }, national: true, enabled: true });
  assert.equal(calls.length, 1, "업종 필터 변경으로 추가 집계 요청을 다시 보내지 않아야 한다");
  assert.equal(calls[0].signal.aborted, false, "업종 필터 변경으로 진행 중인 요청을 중단하지 않아야 한다");

  deferred.resolve(Response.json(makeBenchmarks()));
  await hook.ui.waitFor(() => hook.latest()?.data, { label: "benchmarks data" });
  assert.equal(hook.latest().failed, false);
  assert.equal(Object.keys(hook.latest().data.regions).length, 16);
});

test("useReportAsset은 지역 전환 시 이전 요청을 취소하고 늦게 도착한 이전 응답을 무시한다", async (t) => {
  const seoulDeferred = Promise.withResolvers();
  const signals = new Map();
  t.mock.method(globalThis, "fetch", (url, init) => {
    signals.set(String(url), init?.signal);
    if (String(url).includes("/seoul/")) return seoulDeferred.promise;
    if (String(url).includes("/busan/")) return Promise.resolve(Response.json(makeRegionalAsset("busan")));
    throw new Error("unexpected url: " + url);
  });

  const hook = await mountAssetHook(t);
  await hook.render({ input: makeInput("seoul"), national: false, enabled: true });
  assert.equal(signals.get("/data/report/2026-12-09/seoul/region-seoul.json")?.aborted, false);

  await hook.render({ input: makeInput("busan"), national: false, enabled: true });
  assert.equal(signals.get("/data/report/2026-12-09/seoul/region-seoul.json")?.aborted, true);

  await hook.ui.waitFor(() => hook.latest()?.data?.regionId === "busan", { label: "busan data" });
  // Even if the stale Seoul response resolves later, Busan data must stay intact.
  seoulDeferred.resolve(Response.json(makeRegionalAsset("seoul")));
  await hook.render({ input: makeInput("busan"), national: false, enabled: true });
  assert.equal(hook.latest().data.regionId, "busan");
});

test("useReportAsset은 HTTP 오류와 버전 불일치를 실패로 처리하고 retry()로 복구한다", async (t) => {
  let attempt = 0;
  t.mock.method(globalThis, "fetch", async () => {
    attempt++;
    if (attempt === 1) return new Response(null, { status: 503 });
    if (attempt === 2) return Response.json(makeRegionalAsset("seoul", "region", "seoul", { rulesVersion: "stale" }));
    return Response.json(makeRegionalAsset("seoul"));
  });

  const hook = await mountAssetHook(t);
  const input = makeInput("seoul");
  await hook.render({ input, national: false, enabled: true });

  await hook.ui.waitFor(() => hook.latest()?.failed === true, { label: "HTTP 503 failure" });
  assert.equal(hook.latest().data, undefined);

  await act(async () => {
    hook.latest().retry();
  });
  await hook.ui.waitFor(() => attempt === 2 && hook.latest()?.failed === true, { label: "version mismatch failure" });
  assert.equal(hook.latest().data, undefined);

  await act(async () => {
    hook.latest().retry();
  });
  await hook.ui.waitFor(() => hook.latest()?.data?.regionId === "seoul", { label: "retry recovery" });
  assert.equal(hook.latest().failed, false);
  assert.equal(attempt, 3);
});

test("useReportAsset은 LRU 캐시로 재방문 요청을 생략하고 최근 접근한 benchmarks를 보존한다", async (t) => {
  const counts = new Map();
  t.mock.method(globalThis, "fetch", async (url) => {
    const key = String(url);
    counts.set(key, (counts.get(key) ?? 0) + 1);
    if (key.endsWith("benchmarks.json")) return Response.json(makeBenchmarks());
    const regionId = key.split("/").at(-2);
    return Response.json(makeRegionalAsset(regionId));
  });

  const hook = await mountAssetHook(t);
  const seoul = makeInput("seoul");
  // 1. Load benchmarks first.
  await hook.render({ input: seoul, national: true, enabled: true });
  await hook.ui.waitFor(() => hook.latest()?.data?.regions, { label: "initial benchmarks" });

  // 2. Load 11 regional assets (fills cache to capacity 12 alongside benchmarks).
  for (const id of REGION_IDS.slice(0, 11)) {
    await hook.render({ input: makeInput(id), national: false, enabled: true });
    await hook.ui.waitFor(() => hook.latest()?.data?.regionId === id, { label: `region ${id}` });
  }

  // 3. Re-access benchmarks -> cache hit + promoted to MRU.
  await hook.render({ input: seoul, national: true, enabled: true });
  await hook.ui.waitFor(() => hook.latest()?.data?.regions, { label: "cached benchmarks" });
  assert.equal(counts.get("/data/report/2026-12-09/benchmarks.json"), 1);

  // 4. Load 2 more regions -> evicts oldest regions, NOT benchmarks.
  for (const id of REGION_IDS.slice(11, 13)) {
    await hook.render({ input: makeInput(id), national: false, enabled: true });
    await hook.ui.waitFor(() => hook.latest()?.data?.regionId === id, { label: `region ${id}` });
  }

  await hook.render({ input: seoul, national: true, enabled: true });
  await hook.ui.waitFor(() => hook.latest()?.data?.regions, { label: "benchmarks retained via LRU" });
  assert.equal(counts.get("/data/report/2026-12-09/benchmarks.json"), 1);
});
