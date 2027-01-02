import assert from "node:assert/strict";
import test from "node:test";
import { claimPinnedPopup, isAnyPopupPinned } from "./mapPopupFocus.ts";

test("고정 팝업은 한 번에 하나만 유지되고 새 고정 요청 시 이전 팝업을 닫는다", () => {
  assert.equal(isAnyPopupPinned(), false);

  let closedFirst = 0;
  let closedSecond = 0;

  const releaseFirst = claimPinnedPopup(() => {
    closedFirst += 1;
  });
  assert.equal(isAnyPopupPinned(), true);
  assert.equal(closedFirst, 0);

  const releaseSecond = claimPinnedPopup(() => {
    closedSecond += 1;
  });
  assert.equal(isAnyPopupPinned(), true);
  assert.equal(closedFirst, 1);
  assert.equal(closedSecond, 0);

  // Stale release from first popup must not clear the second popup
  releaseFirst();
  assert.equal(isAnyPopupPinned(), true);

  releaseSecond();
  assert.equal(isAnyPopupPinned(), false);
});
