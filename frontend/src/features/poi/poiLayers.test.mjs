import assert from "node:assert/strict";
import test from "node:test";
import { POI_LAYERS, mountPoiLayer } from "./poiLayers.ts";
import { bindPoiEvents, collectPoiItems, indexPoiCards } from "./poiInteraction.ts";

test("시설 마커와 라벨의 확대 단계, 배치 순서, 정리 순서를 유지한다", () => {
  for (const [key, pointZoom, labelZoom, sizes] of [
    ["schools", 10, 14, [20, 24]],
    ["hospitals", 9, 12, [22, 26]],
    ["markets", 9, 13, [21]],
    ["culture", 8, 14, [18]],
  ]) {
    const config = POI_LAYERS[key];
    const layers = new Map();
    const sources = new Set();
    const images = new Set(config.markers.map((marker) => marker.id));
    const remove = mountPoiLayer(
      {
        addSource: (id) => sources.add(id),
        getStyle: () => ({
          layers: [
            { type: "fill", id: "land" },
            { type: "symbol", id: "names" },
          ],
        }),
        addLayer: (layer, before) => layers.set(layer.id, { ...layer, before }),
        getLayer: (id) => layers.get(id),
        getSource: (id) => sources.has(id),
        hasImage: (id) => images.has(id),
        removeLayer: (id) => layers.delete(id),
        removeSource: (id) => {
          assert.equal(layers.size, 0);
          sources.delete(id);
        },
        removeImage: (id) => images.delete(id),
      },
      config,
    );
    const points = layers.get(config.points),
      labels = layers.get(config.labels);
    assert.equal(points.minzoom, pointZoom);
    assert.equal(points.before, key === "culture" ? undefined : "names");
    assert.equal(labels.minzoom, labelZoom);
    assert.equal(labels.layout["text-size"], 11);
    assert.equal(labels.paint["text-halo-width"], 1.5);
    assert.deepEqual(
      config.markers.map((marker) => marker.size),
      sizes,
    );
    remove();
    assert.equal(sources.size + layers.size + images.size, 0);
  }
});

test("대학과 상급종합병원의 별도 마커 및 라벨 규칙을 유지한다", () => {
  const { schools, hospitals } = POI_LAYERS;
  assert.equal(schools.markers[1].innerDot, true);
  assert.equal(schools.icon[3], schools.markers[1].id);
  assert.deepEqual(schools.opacity(true), ["match", ["get", "kind"], "university", 0.72, 0.45]);
  assert.equal(
    hospitals.markers.every((marker) => marker.innerCross),
    true,
  );
  assert.deepEqual(hospitals.iconSize(1)[4], ["match", ["get", "grade"], "상급종합", 0.54, 0.42]);
  assert.deepEqual(hospitals.text, [
    "step",
    ["zoom"],
    ["case", ["==", ["get", "grade"], "상급종합"], ["get", "name"], ""],
    13,
    ["get", "name"],
  ]);
});

test("같은 지점의 대학 목록과 ID가 없는 문화시설을 누락하지 않고 중복만 제거한다", () => {
  const university = { properties: { cardKey: "univ:1" } };
  const lookup = new Map([["univ:1", ["A", "B"]]]);
  assert.deepEqual(
    collectPoiItems([university, university, { properties: { cardKey: "unknown" } }], lookup),
    ["A", "B"],
  );
  const a = { id: 0, properties: { name: "A" } },
    b = { properties: { name: "B" } };
  assert.deepEqual(collectPoiItems([a, a, b, { properties: { name: "C" } }]), [
    a.properties,
    b.properties,
    { name: "C" },
  ]);
  const { visiblePoints, cardLookup } = indexPoiCards("market", [a, b]);
  assert.deepEqual(collectPoiItems(visiblePoints.features, cardLookup), [
    a.properties,
    b.properties,
  ]);
});

test("겹친 지점은 문화시설, 병원, 시장, 학교 순으로 먼저 보이는 시설이 선택된다", () => {
  const priority = ["culture", "hospitals", "markets", "schools"];
  for (const [i, key] of priority.entries()) {
    for (const [j, other] of priority.entries()) {
      const map = {
        getLayer: (id) => id === POI_LAYERS[other].points,
        getLayoutProperty: () => "visible",
        queryRenderedFeatures: () => [{}],
      };
      assert.equal(
        POI_LAYERS[key].blockedBy.some((hit) => hit(map, 1, 2)),
        j < i,
      );
    }
  }
});

test("호버 미리보기, 클릭 고정, 이동 시 닫기와 이벤트 해제를 처리한다", () => {
  const events = new Map();
  const canvas = { style: { cursor: "" } };
  let moving = false,
    selection = null;
  const map = {
    on: (event, ...args) => events.set(event, args),
    off: (event, ...args) => {
      assert.deepEqual(args, events.get(event));
      events.delete(event);
    },
    getCanvas: () => canvas,
    isMoving: () => moving,
  };
  const unbind = bindPoiEvents(map, POI_LAYERS.culture, collectPoiItems, (next) => {
    selection = typeof next === "function" ? next(selection) : next;
  });
  const emit = (type, name) =>
    events.get(type).at(-1)({ type, point: { x: 3, y: 5 }, features: [{ properties: { name } }] });
  emit("mousemove", "A");
  assert.equal(selection.pinned, false);
  assert.equal(canvas.style.cursor, "pointer");
  emit("mouseleave");
  assert.equal(selection, null);
  emit("click", "B");
  emit("mousemove", "A");
  emit("mouseleave");
  assert.deepEqual(selection, { point: { x: 3, y: 5 }, items: [{ name: "B" }], pinned: true });
  emit("movestart");
  moving = true;
  emit("mousemove", "C");
  assert.equal(selection, null);
  unbind();
  assert.equal(events.size, 0);
  assert.equal(canvas.style.cursor, "");
});
