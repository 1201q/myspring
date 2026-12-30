import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createElement } from "react";
import { createUiSession, createViteTestServer } from "../../../lib/renderUi.mjs";
import { buildScopeReport } from "../dongReport.ts";
import { buildReportModel } from "./reportModel.ts";
import { fixture } from "./fixtures.mjs";

function makeReady(overrides = {}) {
  const input = fixture();
  input.metrics.rulesVersion = "2026-12-16.v1";
  input.metrics.boundaryVersion = "20261001";
  input.metrics.leaves.push({
    code: 1,
    id: "rest_cafes_coffee",
    name: "커피·카페",
    categoryId: "rest_cafes",
  });
  input.metrics.dongs["1111060000"][1] = [65, 8, 5, 30, 28, 30, 24, 30, 18, 3600, 65, 0];
  input.metrics.dongs["1111099999"][1] = [500, 40, 30, 200, 180, 200, 150, 200, 120, 30000, 500, 0];
  input.metrics.dongs["1199999999"][1] = [5000, 400, 350, 2000, 1700, 2000, 1400, 2000, 1100, 300000, 5000, 0];
  input.population.boundaryVersion = "20261001";
  input.boundaries.features.forEach((f) => (f.properties.boundaryVersion = "20261001"));
  input.sigunguData.features.forEach((f) => (f.properties.boundaryVersion = "20261001"));
  const scoped = { ...input, ...overrides };
  const model = buildReportModel(scoped, buildScopeReport(scoped));
  assert.equal(model.status, "ready");
  return model;
}

let server;
before(async () => {
  server = await createViteTestServer();
});
after(async () => {
  await server?.close();
});

test("DistributionChart는 키보드(좌/우/Esc) 탐색, 타 지역 점프, 축 압축을 처리한다", async (t) => {
  const { default: DistributionChart } = await server.ssrLoadModule(
    "/src/features/dong/report/DistributionChart.tsx",
  );
  const ui = createUiSession(t);
  const picked = [];
  let escapedToParent = 0;

  // Include an extreme outlier so (max - min) > 8 * IQR triggers asinh axis compression.
  const points = [
    { code: "p0", name: "극단동", value: 220 },
    ...Array.from({ length: 10 }, (_, i) => ({
      code: `p${i + 1}`,
      name: `일반동${i + 1}`,
      value: 20 - i * 0.5,
    })),
  ];
  const data = {
    metric: "turnover",
    rank: { at: 3, of: points.length },
    points,
    baseline: 18.0,
    validCount: points.length,
  };

  await ui.render(
    createElement(
      "div",
      {
        onKeyDown: (e) => {
          if (e.key === "Escape") escapedToParent++;
        },
      },
      createElement(DistributionChart, {
        data,
        code: "p2",
        base: "서울",
        onPick: (code) => picked.push(code),
      }),
    ),
  );

  assert.ok(ui.container.textContent.includes("축 압축"), "극단 이상치 분포에서는 축 압축을 표시해야 한다");
  const slider = ui.document.querySelector('[role="slider"]');
  assert.equal(slider.getAttribute("aria-valuetext"), "일반동2 19.5%");

  // ArrowRight moves toward higher value (index - 1 -> p1: 일반동1 20.0%) and exposes jump button.
  await ui.pressKey(slider, "ArrowRight");
  assert.equal(slider.getAttribute("aria-valuetext"), "일반동1 20.0%");
  const jumpBtn = [...ui.document.querySelectorAll("button")].find((b) =>
    b.textContent.includes("일반동1 20.0%"),
  );
  assert.ok(jumpBtn);
  await ui.click(jumpBtn);
  assert.deepEqual(picked, ["p1"]);

  // Pressing Escape clears peek back to selected region without bubbling to parent Escape handler.
  await ui.pressKey(slider, "Escape");
  assert.equal(slider.getAttribute("aria-valuetext"), "일반동2 19.5%");
  assert.equal(escapedToParent, 0);
});

test("Flow는 로딩·오류·실제 0건을 구분하고 월별 막대 선택과 연도별 이력 요청을 처리한다", async (t) => {
  const { default: Flow } = await server.ssrLoadModule("/src/features/dong/report/sections/Flow.tsx");
  const ui = createUiSession(t);
  const model = makeReady({ areaCode: "11110", dongCode: "1111060000" });
  let historyRequests = 0;

  // 1. Pending state (recent still loading)
  await ui.render(
    createElement(Flow, {
      model,
      currentMonth: 442,
      flow: {
        key: model.key,
        currentMonth: 442,
        includeTemporary: false,
        detail: null,
        annualFlow: null,
        full: false,
        pending: true,
        error: "",
        requestHistory: () => historyRequests++,
      },
    }),
  );
  assert.ok(ui.container.textContent.includes("자료를 불러오는 중…"));

  // 2. Error state
  await ui.render(
    createElement(Flow, {
      model,
      currentMonth: 442,
      flow: {
        key: model.key,
        currentMonth: 442,
        includeTemporary: false,
        detail: null,
        annualFlow: null,
        full: false,
        pending: false,
        error: "재생 조회 실패",
        requestHistory: () => historyRequests++,
      },
    }),
  );
  assert.ok(ui.container.textContent.includes("자료를 불러오지 못했습니다."));

  // 3. Real zero-activity months (distinct from loading/missing)
  await ui.render(
    createElement(Flow, {
      model,
      currentMonth: 442,
      flow: {
        key: model.key,
        currentMonth: 442,
        includeTemporary: false,
        detail: { months: [[0, 0], [0, 0]] },
        annualFlow: null,
        full: false,
        pending: false,
        error: "",
        requestHistory: () => historyRequests++,
      },
    }),
  );
  assert.ok(ui.container.textContent.includes("개업과 폐업이 없었습니다"));

  // 4. Interactive bar click + request full annual history
  await ui.render(
    createElement(Flow, {
      model,
      currentMonth: 442,
      flow: {
        key: model.key,
        currentMonth: 442,
        includeTemporary: true,
        detail: { months: [[5, 2], [3, 7]] },
        annualFlow: null,
        full: false,
        pending: false,
        error: "",
        requestHistory: () => historyRequests++,
      },
    }),
  );
  assert.ok(ui.container.textContent.includes("한시 점포 포함"));
  const firstBar = ui.document.querySelector('button[aria-label*="개업 5건 폐업 2건"]');
  assert.ok(firstBar);
  await ui.click(firstBar);
  assert.equal(firstBar.getAttribute("aria-pressed"), "true");
  assert.ok(ui.container.textContent.includes("개업 5건 · 폐업 2건"));

  const loadAnnualBtn = [...ui.document.querySelectorAll("button")].find((b) =>
    b.textContent.includes("연도별 개폐업 불러오기"),
  );
  assert.ok(loadAnnualBtn);
  await ui.click(loadAnnualBtn);
  assert.equal(historyRequests, 1);
});

test("Industry는 업종 필터를 적용해도 전체 업종 비중 분모를 유지하고 전체 목록 펼치기를 지원한다", async (t) => {
  const { default: Industry } = await server.ssrLoadModule(
    "/src/features/dong/report/sections/Industry.tsx",
  );
  const ui = createUiSession(t);
  const unfiltered = makeReady({ areaCode: "11110", dongCode: "1111060000" });
  const filtered = makeReady({ areaCode: "11110", dongCode: "1111060000", categoryId: "cafe_dessert" });
  const selected = [];

  await ui.render(createElement(Industry, { model: unfiltered, onSelect: (id) => selected.push(id) }));
  const cafeRowTextBefore = [...ui.document.querySelectorAll("summary")]
    .find((el) => el.textContent.includes("카페·디저트"))
    ?.textContent;
  assert.ok(cafeRowTextBefore?.includes("17.0%"), `expected 65/382 = 17.0%, got ${cafeRowTextBefore}`);

  // Expand remaining categories toggle.
  const expandBtn = [...ui.document.querySelectorAll("button")].find((b) =>
    b.textContent.includes("나머지"),
  );
  assert.ok(expandBtn);
  const countBefore = ui.document.querySelectorAll("details").length;
  await ui.click(expandBtn);
  const countAfter = ui.document.querySelectorAll("details").length;
  assert.ok(countAfter > countBefore);

  // Under category filter, 전체 업종 비중 denominator must remain identical (17.0%, not 100%).
  await ui.render(createElement(Industry, { model: filtered, onSelect: (id) => selected.push(id) }));
  const cafeRowTextAfter = [...ui.document.querySelectorAll("summary")]
    .find((el) => el.textContent.includes("카페·디저트"))
    ?.textContent;
  assert.equal(cafeRowTextAfter, cafeRowTextBefore);

  const resetBtn = [...ui.document.querySelectorAll("button")].find((b) =>
    b.textContent.includes("전체 업종으로 돌아가기"),
  );
  assert.ok(resetBtn);
  await ui.click(resetBtn);
  assert.deepEqual(selected, [""]);
});
