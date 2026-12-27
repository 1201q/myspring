import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { JSDOM } from "jsdom";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import { initialLayers, layerReducer, legendTabs } from "./panelState.ts";
import { cloneDefaultStyles } from "../ui/layerStyles.ts";

let server;
before(async () => {
  server = await createServer({
    root: fileURLToPath(new URL("../../", import.meta.url)),
    configFile: false,
    appType: "custom",
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
});
after(async () => {
  await server?.close();
});

async function render(path, props) {
  const { default: Component } = await server.ssrLoadModule(path);
  return JSDOM.fragment(renderToStaticMarkup(createElement(Component, props)));
}

test("레이어 패널에 선택한 배경과 개업·폐업 표시 상태가 반영된다", async () => {
  const { layers } = layerReducer(initialLayers, { type: "fill", key: "dong" });
  const layerStyles = cloneDefaultStyles();
  layerStyles.biz.showClose = false;
  const html = await render("/src/ui/LayerPanel.tsx", {
    layers,
    layerStyles,
    open: true,
    mobileOpen: false,
  });
  const checked = html.querySelectorAll('[role="radio"][aria-checked="true"]');
  assert.equal(checked.length, 1);
  assert.equal(checked[0].textContent.trim(), "동별");
  assert.deepEqual(
    [...html.querySelectorAll("[aria-pressed]")].map((el) => el.getAttribute("aria-pressed")),
    ["true", "false"],
  );
  assert.ok([...html.querySelectorAll('[role="switch"][aria-checked="false"]')]
    .some((el) => el.textContent.includes("지도 회전·기울기")));
});

test("범례 선택 탭과 본문이 연결되고 순위 패널이 열리면 위치 속성이 적용된다", async () => {
  const state = layerReducer(layerReducer(initialLayers, { type: "fill", key: "dong" }), {
    type: "toggle",
    key: "subway",
  });
  const { dockTabs, activeDockTab } = legendTabs(state);
  const html = await render("/src/ui/InfoDock.tsx", {
    tabs: dockTabs,
    active: activeDockTab,
    rankOpen: true,
  });
  assert.ok(html.querySelector('[data-rank-open="true"]'));
  const selected = html.querySelector('[role="tab"][aria-selected="true"]');
  assert.equal(selected.id, "legend-tab-subway");
  assert.ok(html.querySelector(`[aria-labelledby="${selected.id}"]`));
});

test("미리보기는 툴팁으로, 고정된 상세는 목록 복귀 버튼과 기존 목록 위치로 표시된다", async () => {
  const props = {
    mapInstance: null,
    selectionPopup: { current: null },
    hoverPoint: { x: 120, y: 440 },
    selected: {
      id: 1,
      name: "테스트 가게",
      categoryId: "bakeries",
      permittedAt: "2025-02-01",
      closedAt: null,
    },
    locationIds: [1, 2],
    listTop: null,
    isPinned: false,
  };
  const preview = await render("/src/app/BusinessPopup.tsx", props);
  const tooltip = preview.querySelector('[role="tooltip"][aria-label="인허가 상세"]');
  assert.ok(tooltip);
  assert.equal(tooltip.closest("[style]").style.transform, "translateY(-100%)");
  const pinned = await render("/src/app/BusinessPopup.tsx", {
    ...props,
    isPinned: true,
    listTop: 140,
  });
  assert.equal(pinned.querySelector('[role="tooltip"]'), null);
  assert.ok([...pinned.querySelectorAll("[style]")].some((el) => el.style.top === "140px"));
  assert.match(pinned.textContent, /같은 위치의 기록 2건/);
  assert.ok(pinned.querySelector('button[aria-label="상세 닫기"]'));
});

test("지도 컨트롤은 테마 전환 방향과 GPS 요청 중 비활성 상태를 표시한다", async () => {
  const rail = await render("/src/ui/MapRail.tsx", { map: null, theme: "dark", locating: true });
  assert.ok(rail.querySelector('button[aria-label="라이트 모드로 전환"]'));
  assert.ok(rail.querySelector('button[aria-label="현재 위치를 찾는 중"]').disabled);
  const light = await render("/src/ui/MapRail.tsx", { map: null, theme: "light" });
  assert.ok(light.querySelector('button[aria-label="다크 모드로 전환"]'));
});

/** Opens a drilled-down sheet on top of two app history entries. */
async function openSheet(t, startDepth) {
  const dom = new JSDOM('<main id="root"></main>', { url: "https://localhost/" });
  const { window } = dom;
  const globals = {
    window, document: window.document, HTMLElement: window.HTMLElement,
    MutationObserver: window.MutationObserver,
    ResizeObserver: class { observe() {} disconnect() {} },
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  Object.assign(globalThis, globals);
  const { act } = await import("react");
  const { createRoot } = await import("react-dom/client");
  // BottomSheet keeps its history bookkeeping per module, like one page load.
  server.moduleGraph.invalidateAll();
  const { default: Sheet } = await server.ssrLoadModule("/src/ui/BottomSheet.tsx");
  const root = createRoot(document.getElementById("root"));
  t.after(async () => {
    await act(async () => root.unmount());
    window.close();
    for (const key of Object.keys(globals)) delete globalThis[key];
  });
  const { history } = window;
  // The entry below the map shows whether closing steps back too far and leaves the map.
  history.replaceState({ source: "before" }, "", "/");
  history.pushState({ source: "map" }, "", "?area=41111");
  const pushes = t.mock.method(history, "pushState");
  const jumps = t.mock.method(history, "go");
  const sheet = { depth: startDepth, closed: 0 };
  const draw = () => root.render(createElement(Sheet, {
    title: "리포트", historyDepth: sheet.depth,
    onBack: () => { sheet.depth--; draw(); },
    onClose: () => { sheet.closed++; root.render(null); },
  }));
  await act(async () => draw());
  const markers = pushes.mock.callCount();
  assert.equal(markers, startDepth + 1);
  const wait = (ms) => act(() => new Promise((resolve) => setTimeout(resolve, ms)));
  return {
    sheet, history,
    dialogs: () => document.querySelectorAll('[role="dialog"]').length,
    back: () => act(async () => {
      const popped = new Promise((resolve) => window.addEventListener("popstate", resolve, { once: true }));
      history.back();
      await popped;
    }),
    pressClose: () => act(async () => document.querySelector('button[aria-label="닫기"]').click()),
    /** The sheet swallows the pop of its own cleanup, so watch the result instead of the event. */
    async settle() {
      for (let tries = 0; tries < 60 && (!sheet.closed || history.state?.__dnSheet); tries++) await wait(25);
      await wait(50);
    },
    jumps: () => jumps.mock.calls.map((call) => call.arguments[0]),
    assertOnMap(search = "?area=41111") {
      assert.deepEqual(history.state, { source: "map" });
      assert.equal(window.location.search, search);
      assert.equal(pushes.mock.callCount(), markers, "여는 때 외에는 기록을 추가하지 않는다");
    },
    assertNoPush: () => assert.equal(pushes.mock.callCount(), markers),
  };
}

test("바텀시트 뒤로가기는 기록을 추가하지 않고 하위 단계부터 복귀한 뒤 닫힌다", { timeout: 5000 }, async (t) => {
  const ui = await openSheet(t, 2);
  assert.equal(ui.dialogs(), 1);
  for (const expected of [1, 0]) {
    await ui.back();
    assert.equal(ui.sheet.depth, expected);
    assert.equal(ui.history.state.__dnDepth, expected);
    assert.equal(ui.sheet.closed, 0);
    ui.assertNoPush();
  }
  await ui.back();
  await ui.settle();
  assert.equal(ui.sheet.closed, 1);
  assert.equal(ui.dialogs(), 0);
  assert.deepEqual(ui.jumps(), [], "뒤로가기로 이미 지운 기록을 다시 지우지 않는다");
  ui.assertOnMap();
});

for (const [name, backs, jump] of [
  ["하위 단계에서 바로", 0, -3],
  ["한 단계 뒤로 간 다음", 1, -2],
])
  test(`바텀시트를 ${name} 닫으면 남은 기록만 정리하고 지도에 머문다`, { timeout: 5000 }, async (t) => {
    const ui = await openSheet(t, 2);
    for (let i = 0; i < backs; i++) await ui.back();
    await ui.pressClose();
    await ui.settle();
    assert.equal(ui.sheet.closed, 1);
    assert.equal(ui.dialogs(), 0);
    assert.equal(ui.sheet.depth, 2 - backs, "기록 정리를 뒤로가기로 처리하지 않는다");
    assert.deepEqual(ui.jumps(), [jump]);
    ui.assertOnMap();
  });

for (const [name, close] of [
  ["닫기 버튼으로", (ui) => ui.pressClose()],
  ["뒤로가기로", async (ui) => { for (let i = 0; i < 3; i++) await ui.back(); }],
])
  test(`시트에서 지역을 바꾸고 ${name} 닫아도 주소는 바꾼 지역을 유지한다`, { timeout: 5000 }, async (t) => {
    const ui = await openSheet(t, 2);
    const { syncUrl, releaseUrl } = await server.ssrLoadModule("/src/lib/syncUrl.ts");
    t.after(releaseUrl);
    syncUrl("/?area=30140");
    assert.equal(ui.history.state.__dnDepth, 2, "시트 단계 표시를 보존한다");
    await close(ui);
    await ui.settle();
    assert.equal(ui.sheet.closed, 1);
    ui.assertOnMap("?area=30140");
  });
