import test from "node:test";
import assert from "node:assert/strict";
import { act } from "react";
import { mountHook } from "../../lib/mountHook.mjs";
import { usePlaybackScope } from "./usePlaybackScope.ts";

test("일반구의 동 선택과 뒤로가기 및 타 시도 이동에서 상위 지역과 카메라를 동기화한다", async (t) => {
  const areas = {
    features: [
      { properties: { kind: "si", code: "41110", members: ["41111"] } },
      { properties: { kind: "gu", code: "41111", parent: "41110" } },
    ],
  };
  const render = mountHook(t, ({ region = "gyeonggi" }) => usePlaybackScope(region, areas));
  let state = await render();
  await act(async () => state.changeDong("4111151500"));
  state = await render();
  assert.equal(state.area.code, "41111");
  await act(async () => state.changeDong(null));
  state = await render();
  assert.equal(state.area.code, "41111");
  assert.equal(state.reportDongCode, null);
  const target = { regionId: "seoul", areaCode: "11110" };
  await act(async () => state.changeDong("1111051500", target));
  state = await render({ region: "seoul" });
  assert.deepEqual(state.area, { regionId: "seoul", code: "11110" });
  assert.equal(state.consumeSearchFit(null, false), true);
  assert.equal(state.consumeSearchFit("11110", false), true);
  assert.equal(state.consumeSearchFit("11110", false), false);
  await act(async () => state.changeArea(null));
  state = await render({ region: "seoul" });
  assert.equal(state.area, null);
  assert.equal(state.reportDongCode, null);
  assert.equal(state.consumeSearchFit(null, false), false);
});
