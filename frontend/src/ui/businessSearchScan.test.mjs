import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { act, createElement } from "react";
import { createUiSession, createViteTestServer } from "../lib/renderUi.mjs";

const noop = () => {};
const wait = (ms) => act(() => new Promise((resolve) => setTimeout(resolve, ms)));
const bbox = [126, 36, 129, 38];
const geometry = {
  type: "Polygon",
  coordinates: [[[126.9, 36.9], [127.1, 36.9], [127.1, 37.1], [126.9, 37.1], [126.9, 36.9]]],
};

let server;
before(async () => {
  server = await createViteTestServer();
});
after(async () => {
  await server?.close();
});

/** Opens the real search UI. The list never fills, so the sentinel is always in view. */
async function openSearch(t, respond) {
  const ui = createUiSession(t, { url: "http://localhost/", autoIntersectMs: 1 });
  server.moduleGraph.invalidateAll();
  const { default: FilterCapsule } = await server.ssrLoadModule("/src/ui/FilterCapsule.tsx");
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    if (!String(url).includes("businesses/search?"))
      return Response.json({ version: "1", regions: [], areas: [], dongs: [] });
    requests.push(new URL(url, "http://localhost").searchParams);
    return Response.json(respond(requests.length));
  });

  /** Waits until at least `min` requests were sent and no more follow on their own. */
  async function settle(min) {
    await ui.waitFor(() => requests.length >= min, { timeout: 5000, label: `${min} search requests` });
    for (let seen = -1; seen !== requests.length; ) {
      seen = requests.length;
      await wait(80);
    }
  }

  const props = {
    regions: [{ id: "seoul", name: "서울", bbox }],
    regionId: "seoul", regionName: "서울", onRegionChange: noop,
    areas: [], area: null, onAreaChange: noop, onAreaPreview: noop,
    categories: [], category: "", onCategoryChange: noop, categoryCounts: null,
    categoryError: "", onRetryCategories: noop,
    searchScopeLabel: "서울", searchScopeBbox: bbox, searchBoundary: { id: "seoul", geometry },
    getMapCenter: () => [127, 37], onSelectBusiness: noop, onSelectPlace: noop,
  };
  await ui.render(createElement(FilterCapsule, props));
  const input = ui.document.querySelector("input[type=search]");
  await act(async () => {
    input.focus();
    Object.getOwnPropertyDescriptor(ui.window.HTMLInputElement.prototype, "value").set.call(input, "가게");
    input.dispatchEvent(new ui.window.Event("input", { bubbles: true }));
  });
  await settle(1);
  const button = (text) =>
    [...ui.document.querySelectorAll("button")].find((el) => el.textContent.trim() === text);
  await ui.click(button("상호명"));
  await settle(1);
  return {
    requests,
    button,
    settle,
    rows: () => ui.document.querySelectorAll('[role="option"]').length,
  };
}

let id = 0;
const shop = (longitude) => ({
  id: ++id, name: `가게${id}`, categoryId: "bakeries", longitude, latitude: 37,
  permittedAt: "2020-01-01", closedAt: null,
});
const page = (n, last, items) => ({ items, hasMore: n < last, nextCursor: n < last ? String(n) : null });

test("지역 안 결과가 드물면 자동 조회를 멈추고 누를 때만 이어서 찾는다", { timeout: 20000 }, async (t) => {
  // One match inside the boundary, then nothing but neighbours in the same envelope.
  const ui = await openSearch(t, (n) => page(n, 60, [shop(n === 1 ? 127 : 128)]));
  assert.equal(ui.rows(), 1);
  // The "all" and "business" tabs share one search of at most four pages.
  assert.equal(ui.requests.length, 4);

  await act(async () => ui.button("지역 안에서 계속 찾기").click());
  await ui.settle(8);
  assert.equal(ui.requests.length, 8);
  assert.ok(ui.button("지역 안에서 계속 찾기"));
  assert.ok(ui.requests.every((qs) => qs.get("limit") === "20"));
});

test("지역 안 결과로 페이지가 차면 스크롤 자동 조회를 유지한다", { timeout: 20000 }, async (t) => {
  const ui = await openSearch(t, (n) => page(n, 3, Array.from({ length: 20 }, () => shop(127))));
  await ui.settle(3);
  assert.equal(ui.requests.length, 3);
  assert.equal(ui.rows(), 60);
  assert.equal(ui.button("지역 안에서 계속 찾기"), undefined);
});
