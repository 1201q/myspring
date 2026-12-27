import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { act, createElement } from "react";
import { createServer } from "vite";

async function setup(t) {
  const { window } = new JSDOM('<div id="root"></div><div id="errors"></div>', { url: "http://localhost/" });
  const globals = { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true };
  Object.assign(globalThis, globals);
  // React reports every caught render error; the failures here are the point of the test.
  t.mock.method(console, "error", () => {});
  const server = await createServer({
    root: fileURLToPath(new URL("../../", import.meta.url)),
    configFile: false,
    appType: "custom",
    logLevel: "error",
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  const { default: OptionalOverlay } = await server.ssrLoadModule("/src/app/OptionalOverlay.tsx");
  const { createRoot } = await import("react-dom/client");
  const root = createRoot(document.getElementById("root"));
  t.after(async () => {
    await act(async () => root.unmount());
    await server.close();
    window.close();
    for (const key of Object.keys(globals)) delete globalThis[key];
  });
  const errors = document.getElementById("errors");
  return {
    errors,
    text: () => document.getElementById("root").textContent,
    press: () => act(async () => errors.querySelector("button").click()),
    draw: (load, on = true) =>
      act(async () =>
        root.render([
          createElement("p", { key: "bar" }, "재생 바"),
          on &&
            createElement(
              OptionalOverlay,
              { key: "layer", label: "고도", load, errorHost: errors },
              (Overlay) => createElement(Overlay, { name: "고도 레이어" }),
            ),
        ])),
  };
}
const loaded = async () => ({ default: ({ name }) => name });

test("레이어를 받지 못하면 재생 바를 둔 채 안내하고 재시도로 복구한다", async (t) => {
  const ui = await setup(t);
  let online = false;
  await ui.draw(() => (online ? loaded() : Promise.reject(new Error("chunk"))));
  assert.equal(ui.text(), "재생 바");
  assert.equal(ui.errors.querySelectorAll("[role=alert]").length, 1);
  assert.match(ui.errors.textContent, /고도 레이어를 불러오지 못했습니다\..*다시 시도/);

  online = true;
  await ui.press();
  assert.equal(ui.text(), "재생 바고도 레이어");
  assert.equal(ui.errors.textContent, "");
});

test("재시도도 실패하면 새로고침을 권하고 레이어를 껐다 켜면 다시 받는다", async (t) => {
  const ui = await setup(t);
  let attempts = 0;
  const load = () => (++attempts < 3 ? Promise.reject(new Error("chunk")) : loaded());
  await ui.draw(load);
  await ui.press();
  assert.equal(attempts, 2);
  assert.equal(ui.errors.querySelector("button").textContent, "새로고침");

  await ui.draw(load, false);
  assert.equal(ui.errors.textContent, "");
  await ui.draw(load);
  assert.equal(attempts, 3);
  assert.equal(ui.text(), "재생 바고도 레이어");
});
