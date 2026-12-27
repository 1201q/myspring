import test from "node:test";
import assert from "node:assert/strict";
import { playbackView } from "./playbackView.ts";

test("시도 변경 시 외부 레이어의 이전 월과 지역을 함께 제거하고 늦은 갱신을 무시한다", () => {
  const initial = { version: 0, regionId: "seoul", areaCode: "11110", month: 430 };
  const changed = playbackView(initial, "busan");
  assert.deepEqual(changed, { version: 1, regionId: "busan", areaCode: null, month: null });
  assert.equal(playbackView(changed, initial), changed);
  const ready = playbackView(changed, { regionId: "busan", areaCode: "26110", month: 420 });
  assert.deepEqual(ready, { version: 1, regionId: "busan", areaCode: "26110", month: 420 });
  assert.equal(playbackView(ready, ready), ready);
});
