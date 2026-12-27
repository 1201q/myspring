import assert from "node:assert/strict";
import test from "node:test";
import { isComposingKey } from "./useDismiss.ts";

test("한글 조합 확정과 검색 결과 선택 키를 구별한다", () => {
  for (const key of ["Enter", "Escape", "ArrowDown", "ArrowUp"]) {
    assert.equal(isComposingKey({ key, isComposing: true }), true);
    assert.equal(isComposingKey({ key, isComposing: false, keyCode: 229 }), true);
    assert.equal(isComposingKey({ key, isComposing: false, keyCode: 13 }), false);
  }
});
