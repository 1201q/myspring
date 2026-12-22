import assert from "node:assert/strict";
import test from "node:test";
import { planCamera } from "./mapCamera.ts";

const district = { regionId: "seoul", areaCode: "11110" };
const seoul = { regionId: "seoul", areaCode: null };
const busan = { regionId: "busan", areaCode: null };

test("GPS로 시군구를 벗어나면 시도가 바뀌어도 추가 이동을 하지 않는다", () => {
  for (const target of [seoul, busan]) {
    const gps = { seq: 1, regionId: target.regionId };
    const next = planCamera(district, district, gps);
    assert.equal(next.fit, null);
    assert.deepEqual(next.state, { ...target, gpsSeq: 1 });
    assert.equal(planCamera(next.state, target, gps).fit, null);
    assert.equal(planCamera(next.state, district, gps).fit, target === seoul ? "area" : "region");
  }
});

test("첫 GPS와 경계 밖 좌표는 카메라 맞춤을 생략하고 후속 수동 선택은 유지한다", () => {
  const initial = planCamera(null, seoul, { seq: 1, regionId: "busan" });
  assert.equal(initial.fit, null);
  const outside = planCamera(initial.state, busan, { seq: 2, regionId: null });
  assert.equal(outside.fit, null);
  assert.equal(planCamera(outside.state, seoul).fit, "region");
});

test("수동 시도 전환과 시군구 진입·해제의 이동 범위를 구분한다", () => {
  assert.equal(planCamera(null, seoul).fit, "region");
  assert.equal(planCamera(seoul, district).fit, "area");
  assert.equal(planCamera(district, seoul).fit, "area");
  assert.equal(planCamera(district, busan).fit, "region");
});
