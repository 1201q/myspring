import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { act, createElement } from "react";
import { createServer } from "vite";

const noop = () => {};
const wait = (ms) => act(() => new Promise((resolve) => setTimeout(resolve, ms)));
const bbox = [126, 36, 129, 38];
const geometry = {
  type: "Polygon",
  coordinates: [[[126.9, 36.9], [127.1, 36.9], [127.1, 37.1], [126.9, 37.1], [126.9, 36.9]]],
};

/** Opens the real search UI. The list never fills, so the sentinel is always in view. */
async function openSearch(t, respond) {
  const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost/", pretendToBeVisual: true });
  const { window } = dom;
  window.matchMedia = () => ({ matches: false, addEventListener: noop, removeEventListener: noop });
  window.Element.prototype.scrollIntoView = noop;
  const globals = {
    window,
    document: window.document,
    HTMLElement: window.HTMLElement,
    Element: window.Element,
    MutationObserver: window.MutationObserver,
    getComputedStyle: window.getComputedStyle,
    ResizeObserver: class { observe() {} disconnect() {} },
    IntersectionObserver: class {
      constructor(callback) { this.callback = callback; }
      observe() { this.timer = setTimeout(() => this.callback([{ isIntersecting: true }]), 1); }
      disconnect() { clearTimeout(this.timer); }
    },
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  Object.assign(globalThis, globals);
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    if (!String(url).includes("businesses/search?"))
      return Response.json({ version: "1", regions: [], areas: [], dongs: [] });
    requests.push(new URL(url, "http://localhost").searchParams);
    return Response.json(respond(requests.length));
  });
  const server = await createServer({
    root: fileURLToPath(new URL("../../", import.meta.url)),
    configFile: false,
    appType: "custom",
    logLevel: "error",
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  const { default: FilterCapsule } = await server.ssrLoadModule("/src/ui/FilterCapsule.tsx");
  const { createRoot } = await import("react-dom/client");
  const root = createRoot(document.getElementById("root"));
  /** Waits until at least `min` requests were sent and no more follow on their own. */
  async function settle(min) {
    for (let tries = 0; requests.length < min && tries < 100; tries++) await wait(50);
    for (let seen = -1; seen !== requests.length; ) {
      seen = requests.length;
      await wait(300);
    }
  }
  t.after(async () => {
    await act(async () => root.unmount());
    await server.close();
    window.close();
    for (const key of Object.keys(globals)) delete globalThis[key];
  });
  const props = {
    regions: [{ id: "seoul", name: "서울", bbox }],
    regionId: "seoul", regionName: "서울", onRegionChange: noop,
    areas: [], area: null, onAreaChange: noop, onAreaPreview: noop,
    categories: [], category: "", onCategoryChange: noop, categoryCounts: null,
    categoryError: "", onRetryCategories: noop,
    searchScopeLabel: "서울", searchScopeBbox: bbox, searchBoundary: { id: "seoul", geometry },
    getMapCenter: () => [127, 37], onSelectBusiness: noop, onSelectPlace: noop,
  };
  await act(async () => root.render(createElement(FilterCapsule, props)));
  const input = document.querySelector("input[type=search]");
  await act(async () => {
    input.focus();
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(input, "가게");
    input.dispatchEvent(new window.Event("input", { bubbles: true }));
  });
  await settle(1);
  const button = (text) =>
    [...document.querySelectorAll("button")].find((el) => el.textContent.trim() === text);
  await act(async () => button("상호명").click());
  await settle(1);
  return { requests, button, settle, rows: () => document.querySelectorAll(".dn-menu-item[role=option]").length };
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
