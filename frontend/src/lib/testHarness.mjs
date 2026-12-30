import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { act } from "react";
import { createServer } from "vite";

const frontendRoot = fileURLToPath(new URL("../../", import.meta.url));

/**
 * Installs properties on globalThis and returns a restorer that brings back
 * every previous descriptor (or deletes keys that did not exist before).
 */
export function patchGlobals(overrides) {
  const previous = new Map();
  for (const [key, value] of Object.entries(overrides)) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, {
      value,
      configurable: true,
      writable: true,
      enumerable: true,
    });
  }
  return () => {
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  };
}

/**
 * Creates a Vite SSR module loader configured for Node tests.
 * When a node:test context `t` is passed, the server closes automatically on `t.after`.
 */
export async function createViteLoader(t) {
  const server = await createServer({
    root: frontendRoot,
    configFile: false,
    appType: "custom",
    logLevel: "error",
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  const close = () => server.close();
  if (t) t.after(close);
  return {
    server,
    load: (specifier) => server.ssrLoadModule(specifier),
    invalidate: () => server.moduleGraph.invalidateAll(),
    close,
  };
}

/**
 * Mounts an isolated JSDOM environment on globalThis with automatic React root
 * unmount, window.close(), and exact globalThis restoration via `t.after`.
 */
export async function mountDom(
  t,
  {
    html = '<div id="root"></div>',
    url = "http://localhost/",
    pretendToBeVisual = false,
    globals: extraGlobals = {},
    rootSelector = "#root",
  } = {},
) {
  const dom = new JSDOM(html, { url, pretendToBeVisual });
  const { window } = dom;
  const restoreGlobals = patchGlobals({
    window,
    document: window.document,
    HTMLElement: window.HTMLElement,
    Element: window.Element,
    MutationObserver: window.MutationObserver,
    getComputedStyle: window.getComputedStyle,
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
    IS_REACT_ACT_ENVIRONMENT: true,
    ...extraGlobals,
  });
  const { createRoot } = await import("react-dom/client");
  const container = window.document.querySelector(rootSelector);
  const root = createRoot(container);
  t.after(async () => {
    await act(async () => root.unmount());
    window.close();
    restoreGlobals();
  });
  return { dom, window, document: window.document, root, container };
}
