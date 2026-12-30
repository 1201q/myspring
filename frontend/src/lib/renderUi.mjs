import { fileURLToPath } from "node:url";
import { act } from "react";
import { JSDOM } from "jsdom";
import { createServer } from "vite";

const noop = () => {};
let createRootFn;

/**
 * Creates a headless Vite SSR server for loading `.ts`/`.tsx`/CSS-module files
 * inside `node:test` integration tests. Reuse one server per test file via `before`/`after`.
 */
export function createViteTestServer() {
  return createServer({
    root: fileURLToPath(new URL("../../", import.meta.url)),
    configFile: false,
    appType: "custom",
    logLevel: "error",
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
}

/**
 * Mounts an isolated JSDOM + React 19 root for a single test and restores all
 * `globalThis` bindings on cleanup. Provides deterministic IntersectionObserver control.
 */
export function createUiSession(
  t,
  { url = "http://localhost/", mobile = false, autoIntersectMs = null } = {},
) {
  const dom = new JSDOM('<div id="root"></div>', { url, pretendToBeVisual: true });
  const { window } = dom;
  window.matchMedia = (query) => ({
    matches: mobile && query.includes("max-width"),
    media: query,
    addEventListener: noop,
    removeEventListener: noop,
    addListener: noop,
    removeListener: noop,
  });
  window.Element.prototype.scrollIntoView = noop;

  const intersectionCallbacks = new Set();
  const intersectionTimers = new Set();
  class ControlledIntersectionObserver {
    constructor(callback) {
      this.callback = callback;
    }
    observe() {
      intersectionCallbacks.add(this.callback);
      if (autoIntersectMs !== null) {
        const timer = setTimeout(() => {
          intersectionTimers.delete(timer);
          this.callback([{ isIntersecting: true }]);
        }, autoIntersectMs);
        intersectionTimers.add(timer);
      }
    }
    unobserve() {
      intersectionCallbacks.delete(this.callback);
    }
    disconnect() {
      intersectionCallbacks.delete(this.callback);
    }
  }
  class StubResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }

  const overrides = {
    window,
    document: window.document,
    HTMLElement: window.HTMLElement,
    Element: window.Element,
    Node: window.Node,
    Event: window.Event,
    KeyboardEvent: window.KeyboardEvent,
    MouseEvent: window.MouseEvent,
    MutationObserver: window.MutationObserver,
    getComputedStyle: window.getComputedStyle.bind(window),
    ResizeObserver: StubResizeObserver,
    IntersectionObserver: ControlledIntersectionObserver,
    IS_REACT_ACT_ENVIRONMENT: true,
  };

  const previous = new Map();
  for (const [key, value] of Object.entries(overrides)) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value,
    });
  }

  const container = window.document.getElementById("root");
  let root = null;

  t.after(async () => {
    for (const timer of intersectionTimers) clearTimeout(timer);
    intersectionTimers.clear();
    if (root) await act(async () => root.unmount());
    intersectionCallbacks.clear();
    window.close();
    for (const [key, desc] of previous) {
      if (desc) Object.defineProperty(globalThis, key, desc);
      else delete globalThis[key];
    }
  });

  async function render(element) {
    if (!createRootFn) {
      // Load react-dom/client only after globalThis.window/document exist so React detects DOM input support.
      ({ createRoot: createRootFn } = await import("react-dom/client"));
    }
    if (!root) root = createRootFn(container);
    await act(async () => {
      root.render(element);
    });
  }

  async function click(element) {
    if (!element) throw new Error("Cannot click missing element");
    await act(async () => {
      element.click();
    });
  }

  async function pressKey(element, key) {
    if (!element) throw new Error("Cannot pressKey on missing element");
    await act(async () => {
      element.dispatchEvent(new window.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    });
  }

  async function triggerIntersection(isIntersecting = true) {
    await act(async () => {
      for (const cb of [...intersectionCallbacks]) {
        cb([{ isIntersecting }]);
      }
    });
  }

  async function waitFor(predicate, { timeout = 3000, label = "condition" } = {}) {
    const start = Date.now();
    while (true) {
      const value = predicate();
      if (value) return value;
      if (Date.now() - start >= timeout) {
        throw new Error(`Timed out waiting for ${label}`);
      }
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
      });
    }
  }

  return {
    window,
    document: window.document,
    container,
    render,
    click,
    pressKey,
    triggerIntersection,
    waitFor,
  };
}
