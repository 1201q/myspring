import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createElement } from "react";
import { createUiSession, createViteTestServer } from "../../../lib/renderUi.mjs";
import { buildScopeReport } from "../dongReport.ts";
import { buildReportModel } from "./reportModel.ts";
import { fixture } from "./fixtures.mjs";

function square(x, y, size = 0.04) {
  return {
    type: "Polygon",
    coordinates: [
      [
        [x, y],
        [x + size, y],
        [x + size, y + size],
        [x, y + size],
        [x, y],
      ],
    ],
  };
}

function makeScope(overrides = {}) {
  const input = fixture();
  input.metrics.rulesVersion = "2026-12-16.v1";
  input.metrics.boundaryVersion = "20261001";
  input.population.boundaryVersion = "20261001";
  input.boundaries.features.forEach((f, i) => {
    f.properties.boundaryVersion = "20261001";
    f.geometry = square(126.95 + i * 0.05, 37.55);
  });
  input.sigunguData.features.forEach((f, i) => {
    f.properties.boundaryVersion = "20261001";
    f.geometry = square(126.95 + i * 0.05, 37.55);
  });
  const scoped = { ...input, ...overrides };
  const model = buildReportModel(scoped, buildScopeReport(scoped));
  assert.equal(model.status, "ready");
  return { input: scoped, model };
}

function geoPoints(items, referenceDate = "2026-10") {
  return {
    type: "FeatureCollection",
    referenceDate,
    features: items.map(([name, lng, lat, extra = {}]) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [lng, lat] },
      properties: { name, ...extra },
    })),
  };
}

let server;
before(async () => {
  server = await createViteTestServer();
});
after(async () => {
  await server?.close();
});

async function loadModules() {
  server.moduleGraph.invalidateAll();
  const [{ useReportContext }, { default: Facilities }] = await Promise.all([
    server.ssrLoadModule("/src/features/dong/report/useReportContext.ts"),
    server.ssrLoadModule("/src/features/dong/report/sections/Facilities.tsx"),
  ]);
  return { useReportContext, Facilities };
}

test("시도 단계에서는 시설 GeoJSON을 미리 받지 않고 요청 버튼을 눌렀을 때만 집계한다", async (t) => {
  const fetched = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    const path = String(url);
    fetched.push(path);
    if (path.includes("schools.geojson")) {
      return Response.json(geoPoints([["서울초", 126.97, 37.57, { level: "초등" }]]));
    }
    if (path.includes("hospitals.geojson")) return Response.json(geoPoints([]));
    if (path.includes("traditional-markets.geojson")) return Response.json(geoPoints([]));
    if (path.includes("culture-facilities.geojson")) return Response.json(geoPoints([]));
    if (path.includes("seoul-metropolitan-stations.geojson")) {
      return Response.json(geoPoints([["광화문", 126.97, 37.57, { lineName: "5호선" }]]));
    }
    return new Response(null, { status: 404 });
  });

  const { useReportContext, Facilities } = await loadModules();
  const ui = createUiSession(t);
  const { input, model } = makeScope();
  const regionFeature = {
    type: "Feature",
    geometry: square(126.95, 37.55, 0.1),
    properties: { code: "seoul", name: "서울", fullName: "서울", boundaryVersion: "region" },
  };

  function Harness() {
    const context = useReportContext(input, model, {
      feature: regionFeature,
      map: null,
      economy: null,
      economyLoading: false,
      infra: null,
      infraLoading: false,
      semas: null,
      semasLoading: false,
      semasError: "",
      onRetrySemas: () => {},
    });
    return createElement(Facilities, { context, model });
  }

  await ui.render(createElement(Harness));
  assert.equal(fetched.length, 0, "시도 리포트 초기 진입 시 전국 시설 파일을 미리 받지 않아야 한다");

  const requestBtn = [...ui.document.querySelectorAll("button")].find((b) =>
    b.textContent.includes("이 지역 시설 집계하기"),
  );
  assert.ok(requestBtn);
  await ui.click(requestBtn);

  await ui.waitFor(
    () => ui.container.textContent.includes("학교 1곳") && ui.container.textContent.includes("도시철도 역·노선 1개"),
    { label: "lazy region infra counts" },
  );
  assert.ok(fetched.some((u) => u.includes("schools.geojson")));
  assert.ok(fetched.some((u) => u.includes("seoul-metropolitan-stations.geojson")));
});

test("extra.feature 코드가 현재 지역과 다르면 이전 지역의 시설·임대료 자료를 숨긴다", async (t) => {
  const { useReportContext, Facilities } = await loadModules();
  const ui = createUiSession(t);
  const { input, model } = makeScope({ areaCode: "11110", dongCode: "1111060000" });

  const staleInfra = {
    points: {
      schools: [{ name: "이전동학교", lng: 127, lat: 37 }],
      markets: [],
      hospitals: [],
      culture: [],
    },
    stationPoints: [],
    dates: { schools: "2026-10" },
    stations: [],
    schools: 1,
    schoolNames: ["이전동학교"],
    hospitals: 0,
    hospitalNames: [],
    markets: 0,
    marketNames: [],
    culture: 0,
    cultureNames: [],
  };
  const staleEconomy = {
    sgis: null,
    rents: [
      {
        name: "이전상권",
        quarter: "2026Q2",
        smallRent: 50000,
        smallVacancy: 3.1,
        largeRent: null,
        largeVacancy: null,
        complexRent: null,
        complexVacancy: null,
      },
    ],
  };

  function Harness({ featureCode }) {
    const context = useReportContext(input, model, {
      feature: {
        type: "Feature",
        geometry: square(126.95, 37.55),
        properties: { code: featureCode, name: "동", fullName: "서울 동", boundaryVersion: "20261001" },
      },
      map: null,
      economy: staleEconomy,
      economyLoading: false,
      infra: staleInfra,
      infraLoading: false,
      semas: null,
      semasLoading: false,
      semasError: "",
      onRetrySemas: () => {},
    });
    return createElement(Facilities, { context, model });
  }

  // Mismatched feature code must suppress stale infra and rent data.
  await ui.render(createElement(Harness, { featureCode: "1111099999" }));
  assert.ok(!ui.container.textContent.includes("이전동학교"));
  assert.ok(!ui.container.textContent.includes("이전상권"));
  assert.ok(ui.container.textContent.includes("시설 자료 없음"));

  // Once feature code matches model.code, infra and rent appear.
  await ui.render(createElement(Harness, { featureCode: "1111060000" }));
  assert.ok(ui.container.textContent.includes("이전동학교"));
  assert.ok(ui.container.textContent.includes("이전상권"));
});

test("시군구는 유형별 최대 3곳으로 제한하고 행정동은 전체 목록과 경계 밖 주변 역·임대료 실패를 표시한다", async (t) => {
  const { useReportContext, Facilities } = await loadModules();
  const ui = createUiSession(t);

  const fourSchools = [
    { name: "가학교", lng: 126.96, lat: 37.56 },
    { name: "나학교", lng: 126.96, lat: 37.56 },
    { name: "다학교", lng: 126.96, lat: 37.56 },
    { name: "라학교", lng: 126.96, lat: 37.56 },
  ];
  const infra = {
    points: { schools: fourSchools, markets: [], hospitals: [], culture: [] },
    stationPoints: [{ name: "안국역", sub: "3호선", lng: 126.98, lat: 37.57 }],
    dates: { schools: "2026-10" },
    stations: [
      { name: "안국역", lines: ["3호선"], color: "#ef7c1c", inDong: true },
      { name: "경복궁역", lines: ["3호선"], color: "#ef7c1c", inDong: false },
    ],
    schools: 4,
    schoolNames: fourSchools.map((s) => s.name),
    hospitals: 0,
    hospitalNames: [],
    markets: 0,
    marketNames: [],
    culture: 0,
    cultureNames: [],
  };

  function Harness({ scope, rentFailed }) {
    const context = useReportContext(scope.input, scope.model, {
      feature: {
        type: "Feature",
        geometry: square(126.95, 37.55),
        properties: { code: scope.model.code, name: "테스트", fullName: "테스트", boundaryVersion: "20261001" },
      },
      map: null,
      economy: { sgis: null, rents: [], rentFailed },
      economyLoading: false,
      infra,
      infraLoading: false,
      semas: null,
      semasLoading: false,
      semasError: "",
      onRetrySemas: () => {},
    });
    return createElement(Facilities, { context, model: scope.model });
  }

  // Area level caps listed facilities to 3 and hides dong-only outside station candidates.
  const areaScope = makeScope({ areaCode: "11110" });
  await ui.render(createElement(Harness, { scope: areaScope, rentFailed: false }));
  assert.ok(ui.container.textContent.includes("가학교"));
  assert.ok(ui.container.textContent.includes("다학교"));
  assert.ok(!ui.container.textContent.includes("라학교"), "시군구 단계에서는 유형별 최대 3곳만 나열해야 한다");
  assert.ok(!ui.container.textContent.includes("경복궁역"));

  // Dong level shows all 4 schools, outside station candidate, and rent failure message.
  const dongScope = makeScope({ areaCode: "11110", dongCode: "1111060000" });
  await ui.render(createElement(Harness, { scope: dongScope, rentFailed: true }));
  assert.ok(ui.container.textContent.includes("라학교"), "행정동 단계에서는 전체 시설을 나열해야 한다");
  assert.ok(ui.container.textContent.includes("경계 밖 주변 역 후보 · 경복궁역"));
  assert.ok(ui.container.textContent.includes("임대료 조회 실패"));
});
