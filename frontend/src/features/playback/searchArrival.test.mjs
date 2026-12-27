import test from "node:test";
import assert from "node:assert/strict";
import { onSearchArrival } from "./mapCamera.ts";

test("연속 검색, 사용자 개입, 목적지 이전 중단 시 이전 팝업을 고정하지 않는다", () => {
  const events = new EventTarget();
  const canvas = new EventTarget();
  const map = {
    on: events.addEventListener.bind(events),
    off: events.removeEventListener.bind(events),
    getCanvas: () => canvas,
    getCenter: () => 20,
    project: (x) => ({ x, dist: (p) => Math.abs(x - p.x) }),
  };
  const end = () => events.dispatchEvent(new Event("moveend"));
  const calls = [];
  const cancel = onSearchArrival(map, 20, () => calls.push("A"));
  cancel();
  end();
  onSearchArrival(map, 20, () => calls.push("B"));
  canvas.dispatchEvent(new Event("pointerdown"));
  end();
  onSearchArrival(map, 50, () => calls.push("C"));
  end();
  onSearchArrival(map, 20, () => calls.push("D"));
  end();
  end();
  assert.deepEqual(calls, ["D"]);
});
