import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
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
  return renderToStaticMarkup(createElement(Component, props));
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
  assert.match(html, /role="radio" aria-checked="true">동별/);
  assert.equal(html.match(/role="radio" aria-checked="true"/g)?.length, 1);
  assert.deepEqual(
    [...html.matchAll(/aria-pressed="(true|false)"/g)].map((m) => m[1]),
    ["true", "false"],
  );
  assert.match(html, /role="switch" aria-checked="false"><span[^>]*>지도 회전·기울기<\/span>/);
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
  assert.match(html, /data-rank-open="true"/);
  assert.match(html, /id="legend-tab-subway" aria-selected="true"/);
  assert.match(html, /aria-labelledby="legend-tab-subway"/);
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
  assert.match(preview, /role="tooltip" aria-label="인허가 상세"/);
  assert.match(preview, /transform:translateY\(-100%\)/);
  const pinned = await render("/src/app/BusinessPopup.tsx", {
    ...props,
    isPinned: true,
    listTop: 140,
  });
  assert.doesNotMatch(pinned, /role="tooltip"/);
  assert.match(pinned, /top:140px/);
  assert.match(pinned, /같은 위치의 기록 2건/);
  assert.match(pinned, /aria-label="상세 닫기"/);
});

test("지도 컨트롤은 테마 전환 방향과 GPS 요청 중 비활성 상태를 표시한다", async () => {
  const rail = await render("/src/ui/MapRail.tsx", { map: null, theme: "dark", locating: true });
  assert.match(rail, /aria-label="라이트 모드로 전환"/);
  assert.match(rail, /aria-label="현재 위치를 찾는 중"[^>]*disabled/);
  const light = await render("/src/ui/MapRail.tsx", { map: null, theme: "light" });
  assert.match(light, /aria-label="다크 모드로 전환"/);
});
