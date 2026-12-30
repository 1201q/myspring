import assert from "node:assert/strict";
import { test } from "node:test";
import { act } from "react";
import { mountHook } from "../../lib/mountHook.mjs";
import { useRegionalPoiData } from "./useRegionalPoiData.ts";

const box = {
  type: "Polygon",
  coordinates: [
    [
      [126.9, 37.4],
      [127.1, 37.4],
      [127.1, 37.6],
      [126.9, 37.6],
      [126.9, 37.4],
    ],
  ],
};

const snapshot = {
  type: "FeatureCollection",
  referenceDate: "2026-09",
  features: [
    {
      type: "Feature",
      id: "inside",
      geometry: { type: "Point", coordinates: [127.0, 37.5] },
      properties: { name: "내부 시설" },
    },
    {
      type: "Feature",
      id: "outside",
      geometry: { type: "Point", coordinates: [129.0, 35.1] },
      properties: { name: "외부 시설" },
    },
  ],
};

test("비활성 시 요청하지 않고, 활성화 후 실패 재시도와 경계 내 포인트 필터링을 처리한다", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls += 1;
    if (calls === 1) return new Response(null, { status: 500 });
    return Response.json(snapshot);
  });

  const render = mountHook(t, ({ enabled = false }) =>
    useRegionalPoiData({
      url: "/data/test-poi.geojson",
      enabled,
      boundary: box,
      loadError: "load failed",
      formatError: "bad format",
    }),
  );

  const disabled = await render({ enabled: false });
  assert.equal(calls, 0);
  assert.equal(disabled.data, null);
  assert.equal(disabled.regionalFeatures, null);

  await render({ enabled: true });
  const failed = await render({ enabled: true });
  assert.equal(calls, 1);
  assert.equal(failed.failed, true);

  await act(async () => failed.retry());
  const loaded = await render({ enabled: true });
  assert.equal(calls, 2);
  assert.equal(loaded.failed, false);
  assert.equal(loaded.data?.referenceDate, "2026-09");
  assert.deepEqual(
    loaded.regionalFeatures?.map((f) => f.properties.name),
    ["내부 시설"],
  );
});
