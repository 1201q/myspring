import assert from "node:assert/strict";
import test from "node:test";
import { act, useMemo, useState } from "react";
import { mountHook } from "../../lib/mountHook.mjs";
import { useInvalidLinkNotice } from "./useInvalidLinkNotice.ts";

/** Opens a link to a missing dong and falls back to its parent, as NationalPlayback does. */
async function openBrokenLink(t, parentArea) {
  const render = mountHook(t, () => {
    const [scope, move] = useState(["seoul", parentArea, "9999999999"]);
    const { visible, show, dismiss } = useInvalidLinkNotice(...scope);
    return useMemo(() => ({ visible, show, dismiss, move }), [visible, show, dismiss, move]);
  });
  let ui = await render();
  assert.equal(ui.visible, false);
  const run = async (action) => {
    await act(async () => action(ui));
    ui = await render();
    return ui.visible;
  };
  const shown = await run(({ move, show }) => {
    move(["seoul", parentArea, null]);
    show(parentArea);
  });
  assert.equal(shown, true);
  return run;
}

for (const [name, next] of [
  ["행정동", ["seoul", "11110", "1111051500"]],
  ["시군구", ["seoul", "11140", null]],
  ["시도 전체", ["seoul", null, null]],
  ["다른 시도", ["busan", null, null]],
])
  test(`정상 ${name}(으)로 옮기면 안내가 사라지고 돌아와도 다시 뜨지 않는다`, async (t) => {
    const run = await openBrokenLink(t, "11110");
    assert.equal(await run(({ move }) => move(next)), false);
    assert.equal(await run(({ move }) => move(["seoul", "11110", null])), false);
  });

test("시도 전체로 복구한 안내는 머무는 동안 유지되고 닫을 수 있다", async (t) => {
  const run = await openBrokenLink(t, null);
  assert.equal(await run(({ move }) => move(["seoul", null, null])), true);
  assert.equal(await run(({ dismiss }) => dismiss()), false);
});
