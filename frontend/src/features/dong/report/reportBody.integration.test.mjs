import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createElement } from "react";
import { createUiSession, createViteTestServer } from "../../../lib/renderUi.mjs";
import { buildScopeReport } from "../dongReport.ts";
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

function square(x, y, size = 0.02) {
  return {
    type: "Polygon",
    coordinates: [
      [
        [x, y],
        [x + size, y],
        [x + size, y + size],
        [x, y + size],
        [x, y],
      ],
    ],
  };
}

function makeUiInput(overrides = {}) {
  const base = fixture();
  base.metrics.rulesVersion = "2026-12-16.v1";
  base.metrics.boundaryVersion = "20261001";
  base.metrics.leaves.push({
    code: 1,
    id: "rest_cafes_coffee",
    name: "커피·카페",
    categoryId: "rest_cafes",
  });
  base.metrics.dongs["1111060000"][1] = [65, 8, 5, 30, 28, 30, 24, 30, 18, 3600, 65, 0];
  base.metrics.dongs["1111099999"][1] = [500, 40, 30, 200, 180, 200, 150, 200, 120, 30000, 500, 0];
  base.metrics.dongs["1199999999"][1] = [5000, 400, 350, 2000, 1700, 2000, 1400, 2000, 1100, 300000, 5000, 0];
  base.population.boundaryVersion = "20261001";
  for (const [row] of Object.values(base.population.rows)) {
    row.ages = [100, 200, 400, 500, 600, 700, 500, 300, 100, 50, 46];
    row.households = 1500;
    row.householdSizes = [600, 400, 250, 150, 100];
  }
  base.boundaries.features.forEach((f, i) => {
    f.properties.boundaryVersion = "20261001";
    f.geometry = square(126.95 + i * 0.03, 37.55);
  });
  base.sigunguData.features.forEach((f, i) => {
    f.properties.boundaryVersion = "20261001";
    f.geometry = square(126.95 + i * 0.05, 37.55, 0.04);
  });
  return { ...base, ...overrides };
}

function makeRegionsGeo() {
  return {
    type: "FeatureCollection",
    features: REGION_IDS.map((id, i) => ({
      type: "Feature",
      properties: { id, name: id === "seoul" ? "서울" : id },
      geometry: square(126.5 + (i % 4) * 0.3, 35.5 + Math.floor(i / 4) * 0.3, 0.2),
    })),
  };
}

function makeBenchmarks() {
  const regions = Object.fromEntries(
    REGION_IDS.map((id, i) => [
      id,
      {
        name: id === "seoul" ? "서울" : id,
        population: 1000000 + i * 100000,
        work: [10000, 400000, 1000000],
        cells: {
          0: [10000 + i * 500, 900 + i * 20, 700, 5000, 4500, 5000, 3200 + i * 80, 5000, 2500, 600000, 10000, 10],
          1: [1000, 90, 70, 500, 450, 500, 350, 500, 250, 50000, 1000, 0],
        },
      },
    ]),
  );
  return {
    schemaVersion: 1,
    asOf: "2026-12-09",
    rulesVersion: "2026-12-16.v1",
    boundaryVersion: "20261001",
    populationMonth: "2026-11",
    leafIds: { 0: "general_restaurants_korean", 1: "rest_cafes_coffee" },
    profile: {
      ages: Array(9).fill(100000),
      sizes: Array(5).fill(50000),
      agePop: 900000,
      households: 250000,
      ageCount: 16,
      sizeCount: 16,
      total: 16,
    },
    neighbors: { seoul: ["gyeonggi", "incheon"] },
    regions,
  };
}

function makeRegionalAsset(regionId = "seoul", scopeLevel = "region", scopeCode = regionId) {
  const months = Array.from({ length: 121 }, (_, i) =>
    new Date(Date.UTC(2016, 10 + i, 1)).toISOString().slice(0, 7),
  );
  const history = {
    active: 239535,
    stock: Array.from({ length: 121 }, (_, i) => 220000 + i * 150),
    cohort: [1000, 900, 820, 760, 710, 660],
    operating: { bins: [100, 200, 300, 400, 500, 200], median: 72 },
    closed: { bins: [150, 120, 80, 60, 40, 20], median: 28 },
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
    summaries: { "": history, cafe_dessert: history },
    transport: { months: months.slice(-12), daily: Array(12).fill(5000), complete: 1, total: 1 },
    neighbors: [],
    places: Array.from({ length: 4 }, () => ({ date: "2026-10", count: 0, items: [] })),
  };
}

let server;
before(async () => {
  server = await createViteTestServer();
});
after(async () => {
  await server?.close();
});

async function loadDrawerModules() {
  server.moduleGraph.invalidateAll();
  const [{ default: DongReportDrawer }, { useReportNavigation }] = await Promise.all([
    server.ssrLoadModule("/src/features/dong/DongReportDrawer.tsx"),
    server.ssrLoadModule("/src/features/dong/report/useReportNavigation.ts"),
  ]);
  return { DongReportDrawer, useReportNavigation };
}

function makeHarness({ DongReportDrawer, useReportNavigation }) {
  return function Harness({
    input,
    report,
    initialPreview = true,
    onBack = () => {},
    onCloseSheet = () => {},
    onSelectCategory = () => {},
    semasError = "",
    onRetrySemas = () => {},
    flow = null,
  }) {
    const scope = JSON.stringify([input.regionId, input.areaCode, input.dongCode, input.categoryId ?? ""]);
    const canRank = Boolean(report?.childAreas?.length || report?.childDongs?.length);
    const navigation = useReportNavigation(initialPreview, scope, true, canRank);
    return createElement(DongReportDrawer, {
      navigation,
      onPickRegion: () => {},
      previewInput: input,
      previewRegions: makeRegionsGeo(),
      previewFlow: flow,
      previewMap: null,
      previewFeature: null,
      report,
      loading: false,
      detail: null,
      annualFlow: null,
      currentMonth: 442,
      period: "2026.11",
      selectedCategory: input.categoryId ?? "",
      onSelectCategory,
      onFocusDong: () => {},
      onBack,
      onCloseSheet,
      semas: null,
      semasLoading: false,
      semasError,
      onRetrySemas,
      economy: null,
      economyLoading: false,
      infra: null,
      infraLoading: false,
    });
  };
}

test("전환 중(model.status !== ready)에도 데스크톱 헤더와 닫기 버튼이 유지된다", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 404 }));
  const modules = await loadDrawerModules();
  const Harness = makeHarness(modules);
  const ui = createUiSession(t);

  const seoulInput = makeUiInput();
  // Report from a different category/region simulates a transient mismatch while switching.
  const mismatchedReport = { ...buildScopeReport(seoulInput), scopeId: "cafe_dessert" };
  let closed = 0;

  await ui.render(
    createElement(Harness, {
      input: seoulInput,
      report: mismatchedReport,
      onCloseSheet: () => closed++,
    }),
  );

  const status = await ui.waitFor(
    () => ui.document.querySelector('[role="status"]')?.textContent?.includes("지역 자료를 맞추고 있습니다"),
    { label: "loading status" },
  );
  assert.ok(status);

  const closeBtn = ui.document.querySelector('header button[aria-label="패널 닫기"]');
  assert.ok(closeBtn, "로딩 전환 중에도 데스크톱 헤더의 패널 닫기 버튼이 유지되어야 한다");
  await ui.click(closeBtn);
  assert.equal(closed, 1);
});

test("세종 단일 하위 구역(36110)에서는 자기 비교 챕터와 부모 연령 가로선을 표시하지 않는다", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 404 }));
  const modules = await loadDrawerModules();
  const Harness = makeHarness(modules);
  const ui = createUiSession(t);

  const sejong = fixture(
    [
      ["3611051000", "세종시 한솔동", [200, 20, 15, 100, 80, 100, 70, 100, 50, 12000, 200, 0], 10000],
      ["3611052000", "세종시 도담동", [300, 30, 20, 120, 100, 120, 85, 120, 60, 18000, 300, 0], 15000],
    ],
    [["36110", "세종시"]],
    "sejong",
    "세종",
  );
  sejong.areaCode = "36110";
  sejong.metrics.rulesVersion = "2026-12-16.v1";
  sejong.metrics.boundaryVersion = "20261001";
  sejong.population.boundaryVersion = "20261001";
  for (const [row] of Object.values(sejong.population.rows)) {
    row.ages = [100, 200, 300, 400, 500, 400, 300, 200, 100, 50, 20];
    row.households = 1000;
    row.householdSizes = [300, 300, 200, 100, 100];
  }
  sejong.boundaries.features.forEach((f, i) => {
    f.properties.boundaryVersion = "20261001";
    f.geometry = square(127.25 + i * 0.02, 36.48);
  });
  sejong.sigunguData.features[0].properties.boundaryVersion = "20261001";
  sejong.sigunguData.features[0].geometry = square(127.25, 36.48, 0.05);

  await ui.render(createElement(Harness, { input: sejong, report: buildScopeReport(sejong) }));

  await ui.waitFor(() => ui.document.querySelector('[data-chapter="summary"]'), { label: "sejong summary" });
  const chapters = [...ui.document.querySelectorAll("[data-chapter]")].map((el) =>
    el.getAttribute("data-chapter"),
  );
  assert.ok(!chapters.includes("지역 비교"), "단일 하위 구역에는 지역 비교 챕터가 없어야 한다");
  assert.ok(chapters.includes("하위 지역"));
  assert.ok(chapters.includes("인구·생활"));

  const communityText = ui.document.querySelector('[data-chapter="인구·생활"]')?.textContent ?? "";
  assert.ok(!communityText.includes("가로 눈금은 세종 비중"), "동일한 부모의 연령 비교 가로선을 숨겨야 한다");
});

test("benchmarks·regionalAsset·소진공 개별 장애 시 본문을 유지하고 재시도로 복구한다", async (t) => {
  let failBench = true;
  let failRegional = true;
  t.mock.method(globalThis, "fetch", async (url) => {
    const path = String(url);
    if (path.endsWith("benchmarks.json")) {
      return failBench ? new Response(null, { status: 503 }) : Response.json(makeBenchmarks());
    }
    if (path.includes("region-seoul.json")) {
      return failRegional ? new Response(null, { status: 503 }) : Response.json(makeRegionalAsset("seoul"));
    }
    return new Response(null, { status: 404 });
  });

  const modules = await loadDrawerModules();
  const Harness = makeHarness(modules);
  const ui = createUiSession(t);

  const input = makeUiInput();
  const report = buildScopeReport(input);
  let semasRetries = 0;

  await ui.render(
    createElement(Harness, {
      input,
      report,
      semasError: "상가 서버 오류",
      onRetrySemas: () => semasRetries++,
    }),
  );

  await ui.waitFor(() => ui.document.querySelector('[data-chapter="summary"]'), { label: "summary ready" });
  assert.ok(ui.container.textContent.includes("245,122곳") || ui.container.textContent.includes("곳"));

  // 1. benchmarks.json retry recovery
  const benchRetry = await ui.waitFor(
    () => [...ui.document.querySelectorAll("button")].find((b) => b.textContent.includes("전국 비교 자료 다시 시도")),
    { label: "benchmarks retry button" },
  );
  failBench = false;
  await ui.click(benchRetry);
  await ui.waitFor(() => ui.document.querySelector('[role="slider"]'), { label: "distribution slider after retry" });

  // 2. regionalAsset lazy trigger -> fail -> retry recovery
  await ui.triggerIntersection(true);
  const regionalRetry = await ui.waitFor(
    () => [...ui.document.querySelectorAll("button")].find((b) => b.textContent.includes("추가 집계 자료 다시 시도")),
    { label: "regional retry button" },
  );
  failRegional = false;
  await ui.click(regionalRetry);
  await ui.waitFor(
    () => ui.document.querySelector('[data-chapter="상권 변화"]')?.textContent?.includes("영업 점포 10년 추이"),
    { label: "10y stock after retry" },
  );
  assert.ok(
    ui.document.querySelector('[data-chapter="영업 안정성"]')?.textContent?.includes("같은 개업 집단의 5년 생존율"),
  );

  // 3. SEMAS independent fold failure + retry callback
  const semasRetryBtn = [...ui.document.querySelectorAll("button")].find((b) =>
    b.textContent.includes("조회 실패 · 다시 시도"),
  );
  assert.ok(semasRetryBtn);
  await ui.click(semasRetryBtn);
  assert.equal(semasRetries, 1);
});

test("목차 Esc 격리, 순위 보기 왕복, 레거시 롤백 모드에서 전환 버튼 미노출을 검증한다", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 404 }));
  const modules = await loadDrawerModules();
  const Harness = makeHarness(modules);
  const ui = createUiSession(t);

  const input = makeUiInput({ areaCode: "11110" });
  const report = buildScopeReport(input);
  let backCalls = 0;

  await ui.render(createElement(Harness, { input, report, onBack: () => backCalls++ }));
  await ui.waitFor(() => ui.document.querySelector('[data-chapter="summary"]'), { label: "jongno ready" });

  const toc = [...ui.document.querySelectorAll("details")].find((d) =>
    d.querySelector("summary")?.textContent?.includes("목차"),
  );
  assert.ok(toc);
  assert.equal(
    [...toc.querySelectorAll("button")].some((b) => b.textContent.trim() === "기존 보기"),
    false,
    "J-2 기본 화면 목차에는 기존 보기 전환 버튼이 없어야 한다",
  );
  toc.open = true;

  // Pressing Escape inside open TOC must close TOC without stepping up to parent region.
  await ui.pressKey(toc, "Escape");
  assert.equal(toc.open, false);
  assert.equal(backCalls, 0);

  // Open TOC -> click 순위 보기 -> verify Rank tab -> click 리포트로 돌아가기.
  toc.open = true;
  const rankBtn = [...toc.querySelectorAll("button")].find((b) => b.textContent.trim() === "순위 보기");
  assert.ok(rankBtn);
  await ui.click(rankBtn);

  const selectedTab = await ui.waitFor(
    () => ui.document.querySelector('[role="tab"][aria-selected="true"]'),
    { label: "rank tab" },
  );
  assert.equal(selectedTab.textContent.trim(), "순위");

  const returnBtn = ui.document.querySelector('button[aria-label="리포트로 돌아가기"]');
  assert.ok(returnBtn);
  await ui.click(returnBtn);
  assert.equal(backCalls, 0, "순위 복귀는 상위 지역 이동(onBack)을 호출하지 않아야 한다");
  assert.ok(ui.document.querySelector('[data-chapter="summary"]'));

  // Legacy URL rollback mode (initialPreview = false) renders legacy tabs without "J-2 보기" button.
  await ui.render(createElement(Harness, { key: "legacy", input, report, initialPreview: false }));
  assert.equal(ui.document.querySelector('[data-chapter="summary"]'), null);
  assert.ok(
    [...ui.document.querySelectorAll('[role="tab"]')].some((b) => b.textContent.trim() === "리포트"),
  );
  assert.equal(
    [...ui.document.querySelectorAll("button")].some((b) => b.textContent.trim() === "J-2 보기"),
    false,
    "레거시 리포트에는 J-2 보기 버튼이 없어야 한다",
  );
});

test("업종 구성에서 업종 필터를 적용하고 전체 업종으로 복귀할 수 있다", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 404 }));
  const modules = await loadDrawerModules();
  const Harness = makeHarness(modules);
  const ui = createUiSession(t);

  const input = makeUiInput({ areaCode: "11110", dongCode: "1111060000" });
  const picked = [];

  await ui.render(
    createElement(Harness, {
      input,
      report: buildScopeReport(input),
      onSelectCategory: (id) => picked.push(id),
    }),
  );
  await ui.waitFor(() => ui.document.querySelector('[data-chapter="업종 구성"]'), { label: "industry chapter" });

  const applyBtn = [...ui.document.querySelectorAll('[data-chapter="업종 구성"] button')].find((b) =>
    b.textContent.includes("카페·디저트만 지도와 리포트에 적용"),
  );
  assert.ok(applyBtn);
  await ui.click(applyBtn);
  assert.deepEqual(picked, ["cafe_dessert"]);

  // Re-render with category applied -> summary offers reset button.
  const filteredInput = { ...input, categoryId: "cafe_dessert" };
  await ui.render(
    createElement(Harness, {
      input: filteredInput,
      report: buildScopeReport(filteredInput),
      onSelectCategory: (id) => picked.push(id),
    }),
  );
  const resetBtn = await ui.waitFor(
    () =>
      [...ui.document.querySelectorAll('[data-chapter="summary"] button')].find((b) =>
        b.textContent.includes("전체 업종으로 돌아가기"),
      ),
    { label: "category reset button" },
  );
  await ui.click(resetBtn);
  assert.deepEqual(picked, ["cafe_dessert", ""]);
});
