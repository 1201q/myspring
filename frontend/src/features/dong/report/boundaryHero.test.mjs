import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createElement } from "react";
import { createUiSession, createViteTestServer } from "../../../lib/renderUi.mjs";

function rect(x, y, w = 0.05, h = 0.05) {
  return [
    [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
      [x, y],
    ],
  ];
}

let server;
before(async () => {
  server = await createViteTestServer();
});
after(async () => {
  await server?.close();
});

test("BoundaryHero는 MultiPolygon 섬을 누락하지 않고 시도·일반구 시 내부 직계 경계선을 그린다", async (t) => {
  const { default: BoundaryHero } = await server.ssrLoadModule(
    "/src/features/dong/report/BoundaryHero.tsx",
  );
  const ui = createUiSession(t);

  // 1. MultiPolygon (mainland + island) at region level with 2 top-level areas + 2 child gu.
  const regions = {
    features: [
      {
        properties: { id: "gyeonggi", name: "경기" },
        geometry: {
          type: "MultiPolygon",
          coordinates: [rect(127.0, 37.2, 0.2, 0.2), rect(126.7, 37.25, 0.04, 0.04)],
        },
      },
    ],
  };
  const sigunguData = {
    features: [
      {
        properties: { code: "41110", kind: "si", parent: null, members: ["41111", "41113"] },
        geometry: { type: "Polygon", coordinates: rect(127.0, 37.2, 0.1, 0.2) },
      },
      {
        properties: { code: "41111", kind: "gu", parent: "41110" },
        geometry: { type: "Polygon", coordinates: rect(127.0, 37.2, 0.1, 0.1) },
      },
      {
        properties: { code: "41113", kind: "gu", parent: "41110" },
        geometry: { type: "Polygon", coordinates: rect(127.0, 37.3, 0.1, 0.1) },
      },
      {
        properties: { code: "41220", kind: "sgg", parent: null },
        geometry: { type: "Polygon", coordinates: rect(127.1, 37.2, 0.1, 0.2) },
      },
    ],
  };
  const boundaries = {
    features: [
      {
        properties: { code: "4111151000" },
        geometry: { type: "Polygon", coordinates: rect(127.0, 37.2, 0.05, 0.1) },
      },
      {
        properties: { code: "4111152000" },
        geometry: { type: "Polygon", coordinates: rect(127.05, 37.2, 0.05, 0.1) },
      },
    ],
  };

  // Region level: MultiPolygon keeps both subpaths (2 'Z's), internal child path draws 2 non-gu areas.
  await ui.render(
    createElement(BoundaryHero, {
      input: { regionId: "gyeonggi", areaCode: null, dongCode: null, sigunguData, boundaries },
      regions,
      height: 10,
    }),
  );
  const topShape = ui.document.querySelector('svg path[fill="#3684f4"]');
  assert.ok(topShape);
  assert.equal((topShape.getAttribute("d").match(/Z/g) || []).length, 2, "섬 폴리곤을 유지해야 한다");
  const regionInner = ui.document.querySelector('svg path[stroke="#ffffff"]');
  assert.ok(regionInner, "시도 내부에 직계 시군구 경계선을 그려야 한다");
  assert.equal((regionInner.getAttribute("d").match(/Z/g) || []).length, 2, "시도 내부에 일반구를 중복 포함하지 않아야 한다");

  // General-gu city level (41110): internal child path draws its 2 child gu polygons.
  await ui.render(
    createElement(BoundaryHero, {
      input: { regionId: "gyeonggi", areaCode: "41110", dongCode: null, sigunguData, boundaries },
      regions,
      height: 10,
    }),
  );
  const siInner = ui.document.querySelector('svg path[stroke="#ffffff"]');
  assert.ok(siInner);
  assert.equal((siInner.getAttribute("d").match(/Z/g) || []).length, 2);

  // Gu level (41111): internal child path draws its 2 child dongs.
  await ui.render(
    createElement(BoundaryHero, {
      input: { regionId: "gyeonggi", areaCode: "41111", dongCode: null, sigunguData, boundaries },
      regions,
      height: 10,
    }),
  );
  const guInner = ui.document.querySelector('svg path[stroke="#ffffff"]');
  assert.ok(guInner);
  assert.equal((guInner.getAttribute("d").match(/Z/g) || []).length, 2);

  // Dong level: no internal child boundary lines.
  await ui.render(
    createElement(BoundaryHero, {
      input: {
        regionId: "gyeonggi",
        areaCode: "41111",
        dongCode: "4111151000",
        sigunguData,
        boundaries,
      },
      regions,
      height: 10,
    }),
  );
  assert.equal(ui.document.querySelector('svg path[stroke="#ffffff"]'), null);
});

test("BoundaryHero는 단일 하위 구역(세종) 내부선을 생략하고 면적 0 경계에서 안전하게 null을 반환한다", async (t) => {
  const { default: BoundaryHero } = await server.ssrLoadModule(
    "/src/features/dong/report/BoundaryHero.tsx",
  );
  const ui = createUiSession(t);

  const singleArea = {
    features: [{ properties: { code: "36110", kind: "sgg", parent: null }, geometry: { type: "Polygon", coordinates: rect(127.2, 36.4, 0.1, 0.1) } }],
  };
  const sejongRegions = {
    features: [{ properties: { id: "sejong" }, geometry: { type: "Polygon", coordinates: rect(127.2, 36.4, 0.1, 0.1) } }],
  };

  await ui.render(
    createElement(BoundaryHero, {
      input: { regionId: "sejong", areaCode: null, dongCode: null, sigunguData: singleArea, boundaries: { features: [] } },
      regions: sejongRegions,
      height: 8,
    }),
  );
  assert.ok(ui.document.querySelector('svg path[fill="#3684f4"]'));
  assert.equal(ui.document.querySelector('svg path[stroke="#ffffff"]'), null, "하위 지역이 1곳뿐이면 내부선을 그리지 않아야 한다");

  // Degenerate zero-size polygon produces infinite scale -> renders null safely.
  const degenerate = {
    features: [{ properties: { id: "bad" }, geometry: { type: "Polygon", coordinates: [[[127, 37], [127, 37], [127, 37]]] } }],
  };
  await ui.render(
    createElement(BoundaryHero, {
      input: { regionId: "bad", areaCode: null, dongCode: null, sigunguData: { features: [] }, boundaries: { features: [] } },
      regions: degenerate,
      height: 8,
    }),
  );
  assert.equal(ui.document.querySelector("svg"), null);
});
