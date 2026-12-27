import assert from "node:assert/strict";
import test from "node:test";
import { manageSheetFocus } from "./sheetFocus.ts";

test("모달에서만 배경과 Tab 이동을 제한하고 닫을 때 포커스를 복원한다", (t) => {
  const app = { inert: false };
  const doc = { getElementById: () => app };
  class Control extends EventTarget {
    ownerDocument = doc;
    tabIndex = 0;
    isConnected = true;
    focus() { doc.activeElement = this; }
    getClientRects() { return [{}]; }
    matches() { return false; }
    closest() { return null; }
  }
  globalThis.HTMLElement = Control;
  globalThis.getComputedStyle = () => ({ visibility: "visible" });
  t.after(() => {
    delete globalThis.HTMLElement;
    delete globalThis.getComputedStyle;
  });
  const trigger = new Control(), sheet = new Control(), a = new Control(), b = new Control();
  sheet.querySelectorAll = () => [a, b];
  const tab = (shiftKey) => sheet.dispatchEvent(Object.assign(
    new Event("keydown", { cancelable: true }), { key: "Tab", shiftKey }));
  trigger.focus();
  const close = manageSheetFocus(sheet, true);
  assert.equal(app.inert, true);
  assert.equal(doc.activeElement, a);
  assert.equal(tab(true), false);
  assert.equal(doc.activeElement, b);
  assert.equal(tab(false), false);
  assert.equal(doc.activeElement, a);
  close();
  assert.equal(doc.activeElement, trigger);
  assert.equal(app.inert, false);
  const release = manageSheetFocus(sheet, false);
  assert.equal(tab(true), true);
  assert.equal(app.inert, false);
  release();
});
