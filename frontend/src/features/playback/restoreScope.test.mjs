import assert from "node:assert/strict";
import test from "node:test";
import { restoreScope } from "./restoreScope.ts";

const code = "4111151500";
const areas = { features: [
  { properties: { kind: "si", code: "41110", members: ["41111"] } },
  { properties: { kind: "gu", code: "41111", parent: "41110" } },
] };
const dongs = { features: [{ properties: { code } }] };

test("경계 도착 전 공유 링크의 지역을 유지한다", () => {
  assert.deepEqual(restoreScope("41111", code, null, null), { areaCode: "41111", invalidDong: false });
  assert.equal(restoreScope("41111", code, areas, null).invalidDong, false);
});

test("폐지된 동은 유효한 상위 지역으로 복원하고 일반구는 시보다 우선한다", () => {
  assert.deepEqual(restoreScope("41111", "9999999999", areas, dongs),
    { areaCode: "41111", invalidDong: true });
  assert.equal(restoreScope("41110", code, areas, dongs).areaCode, "41111");
  assert.equal(restoreScope(null, code, areas, dongs).areaCode, "41111");
  assert.equal(restoreScope("99999", null, areas, dongs).areaCode, null);
});
