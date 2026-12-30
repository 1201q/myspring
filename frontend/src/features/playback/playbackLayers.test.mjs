import assert from "node:assert/strict";
import test from "node:test";
import { MAP_PALETTE } from "../../lib/theme.ts";
import { DEFAULT_LAYER_STYLES } from "../../ui/layerStyles.ts";
import { assignUniquePosIds } from "../../data/decodePlayback.ts";
import { groupLocations } from "../business/locationGroups.ts";
import { binaryPoints, dedupedBinaryPoints, pointVisibility } from "./playbackPoints.ts";
import { businessLayers, pointOpacityAtZoom } from "./businessLayers.ts";
import { placeLayers } from "./placeLayers.ts";
import { regionLayers } from "./regionLayers.ts";
import { playbackPicking } from "./playbackPicking.ts";

const points = (ids, temp) => ({
  length: ids.length,
  pos: new Float32Array(ids.flatMap(() => [127, 37])),
  cat: new Float32Array(ids.map(() => 2)),
  month: new Float32Array(ids.map(() => 10)),
  ids: new Uint32Array(ids),
  temp: new Uint8Array(temp),
});
const data = { open: points([1, 2, 3], [0, 1, 0]), close: points([4, 5], [0, 0]) };
const area = [new Float32Array([1, 1, 0]), new Float32Array([0, 1])];
const palette = MAP_PALETTE.dark;
const regionId = "seoul";

function model(visibleKinds = [true, true]) {
  const flags = pointVisibility(data, area, false);
  const locations = groupLocations([data.open, data.close], 9, 10, [2], flags, visibleKinds);
  return {
    data,
    from: 9,
    currentMonth: 10,
    codes: [2],
    visibleKinds,
    locations,
    overlappingLocations: [...locations.values()].filter((g) => g.ids.length > 1),
    binaryData: binaryPoints(data, flags),
  };
}

test("지역·한시 필터 결과가 점 속성과 위치별 업체 목록에 동일하게 적용된다", () => {
  const { binaryData, overlappingLocations } = model();
  assert.deepEqual([...binaryData[0].attributes.getFilterCategory.value], [2, 1, 2, 0, 2, 0]);
  assert.deepEqual([...binaryData[1].attributes.getFilterCategory.value], [2, 0, 2, 1]);
  assert.deepEqual(overlappingLocations[0].ids, [1, 5]);
  assert.equal(binaryData[0].attributes.getPosition.value, data.open.pos);
  assert.equal(binaryData[1].attributes.getFilterValue.value, data.close.month);
  assert.equal(pointVisibility(data, null, true), null);
  assert.deepEqual([...pointVisibility(data, area, true)[0]], [1, 1, 0]);
  assert.equal(binaryPoints(null, null), null);
});

test("배경 및 겹쳐 보기 설정에 따른 확대 단계별 투명도를 유지한다", () => {
  const zooms = [10, 11, 13, 15];
  assert.deepEqual(
    zooms.map((z) => pointOpacityAtZoom(z, false, true)),
    [0.19, 0.34, 0.58, 0.82],
  );
  assert.deepEqual(
    zooms.map((z) => pointOpacityAtZoom(z, true, true)),
    [0.6, 0.9, 0.9, 0.9],
  );
  assert.equal(pointOpacityAtZoom(10, false, false), 1);
});

test("개업·폐업 점과 중복 개수의 클릭 대상 및 지역 선택 모드가 일치한다", () => {
  let selection;
  const options = {
    map: null,
    regionId,
    points: model(),
    biz: DEFAULT_LAYER_STYLES.biz,
    palette,
    pointOpacity: 1,
    showLocationCounts: true,
    extensions: [],
    onSelect: (...args) => {
      selection = args;
    },
  };
  const [open, close, count] = businessLayers(options);
  assert.deepEqual(
    [open.id, close.id, count.id],
    ["region-events-seoul-0", "region-events-seoul-1", "same-location-counts"],
  );
  assert.deepEqual(open.props.filterRange, [8.5, 10.5]);
  assert.deepEqual(open.props.filterCategories, [[2], [1]]);
  assert.equal(open.props.onClick({ index: 0, x: 8, y: 9 }), true);
  assert.deepEqual(selection, [[1, 5], [127, 37], { x: 8, y: 9 }]);
  assert.equal(count.props.getText(count.props.data[0]), "2");
  count.props.onClick({ object: count.props.data[0], x: 9, y: 10 });
  assert.deepEqual(selection, [[1, 5], [127, 37], { x: 9, y: 10 }]);
  const hidden = businessLayers({ ...options, points: model([false, true]) });
  assert.equal(hidden[0].props.visible, false);
  assert.deepEqual(hidden[2].props.data, []);
  const selecting = businessLayers({ ...options, regionSelectMode: true });
  assert.ok(selecting.every((l) => !l.props.pickable));
  assert.equal(selecting[2].props.visible, false);
  const moving = businessLayers({ ...options, pointOpacity: 0.5, mapMoving: true });
  assert.ok(moving.every((l) => !l.props.pickable));
  assert.equal(moving[0].props.autoHighlight, false);
  assert.equal(moving[0].props.visible, true);
  assert.equal(moving[2].props.visible, true);
});

test("지역 시트 미리보기와 지도 선택을 구분하고 하위 구 재클릭은 상위 시로 이동한다", () => {
  const si = { properties: { kind: "si", code: "10000" } };
  const gu = { properties: { kind: "gu", code: "10001", parent: "10000" } };
  let selected;
  const options = {
    palette,
    theme: "dark",
    sigunguData: { type: "FeatureCollection", features: [si, gu] },
    areaFeature: gu,
    regionSheet: { open: false, drilledCode: null },
    regionSelectMode: true,
    changeArea: (code) => {
      selected = code;
    },
  };
  const { sigunguSelectLayer, areaOutline } = regionLayers(options);
  assert.equal(areaOutline.id, "sigungu-selected");
  assert.deepEqual(sigunguSelectLayer.props.data.features, [gu]);
  assert.equal(sigunguSelectLayer.props.onClick({ object: gu }), true);
  assert.equal(selected, "10000");
  const preview = regionLayers({
    ...options,
    regionSelectMode: false,
    regionSheet: { open: true, drilledCode: null },
    previewArea: "10001",
  });
  assert.equal(preview.sigunguSelectLayer.props.pickable, false);
  assert.equal(preview.previewOutlineLayer.props.data, gu);

  const dong1 = { properties: { code: "1000151000", name: "가동", fullName: "시 구 가동" } };
  const dongOther = { properties: { code: "9999951000", name: "나동", fullName: "타구 나동" } };
  let pickedDong;
  const dongLayers = regionLayers({
    ...options,
    dongBoundaries: { type: "FeatureCollection", features: [dong1, dongOther] },
    selectedDongFeature: null,
    changeDong: (code) => {
      pickedDong = code;
    },
  });
  assert.equal(dongLayers.dongSelectLayer.id, "dong-map-select");
  assert.deepEqual(dongLayers.dongSelectLayer.props.data.features, [dong1]);
  assert.equal(dongLayers.dongSelectLayer.props.onClick({ object: dong1 }), true);
  assert.equal(pickedDong, "1000151000");

  const reclickLayers = regionLayers({
    ...options,
    dongBoundaries: { type: "FeatureCollection", features: [dong1, dongOther] },
    selectedDongFeature: dong1,
    changeDong: (code) => {
      pickedDong = code;
    },
  });
  assert.equal(reclickLayers.dongOutline.id, "dong-selected");
  assert.equal(reclickLayers.dongSelectLayer.props.onClick({ object: dong1 }), true);
  assert.equal(pickedDong, null);
});

test("동별·인구 카드는 시설과 겹치면 선택되지 않고 지하철 승하차는 인구 카드보다 우선한다", () => {
  const object = { properties: { code: "11000" } };
  const features = { type: "FeatureCollection", features: [object] };
  let selected;
  const options = {
    map: null,
    regionId,
    dong: features,
    population: features,
    onSelect: (card) => {
      selected = card;
    },
  };
  const hit = { object, x: 12, y: 8 };
  const [population, dong] = placeLayers(options);
  assert.equal(population.props.onClick(hit), true);
  assert.equal(selected.kind, "population");
  assert.equal(dong.props.onClick(hit), true);
  assert.deepEqual(selected, {
    kind: "dong",
    code: "11000",
    regionId,
    pinned: true,
    point: { x: 12, y: 8 },
  });
  const map = {
    getLayer: (id) => id === "culture-facility-points",
    queryRenderedFeatures: () => [{}],
  };
  assert.ok(placeLayers({ ...options, map }).every((layer) => !layer.props.onClick(hit)));
  const station = {
    ...map,
    getLayer: (id) => id.startsWith("subway-ridership-"),
    getZoom: () => 15,
    getSource: () => ({}),
  };
  assert.equal(placeLayers({ ...options, map: station })[0].props.onClick(hit), false);
});

test("점 호버는 재생을 멈추고 고정된 카드를 유지한다", () => {
  let playing = true,
    group,
    card = { pinned: true };
  const { onHover } = playbackPicking({
    map: null,
    regionId,
    data,
    locations: model().locations,
    onHoverLocation: (value) => {
      group = value;
    },
    setPlaying: (v) => {
      playing = v;
    },
    setCard: (update) => {
      card = update(card);
    },
    setHoveredRegionId: () => {},
  });
  onHover({ picked: true, index: 0, layer: { id: "region-events-seoul-0" }, x: 3, y: 5 });
  assert.equal(playing, false);
  assert.deepEqual(group.ids, [1, 5]);
  assert.deepEqual(card, { pinned: true });
});

test("누적 구간은 동일 좌표를 종류별 1점으로 압축하고 클릭·호버 인덱스를 원본으로 복원한다", () => {
  const open = {
    length: 4,
    pos: new Float32Array([127, 37, 127, 37, 127.05, 37.05, 127.05, 37.05]),
    cat: new Float32Array([2, 2, 2, 3]),
    month: new Float32Array([1, 20, 25, 30]),
    ids: new Uint32Array([10, 11, 12, 13]),
    temp: new Uint8Array([0, 0, 0, 0]),
  };
  const close = {
    length: 2,
    pos: new Float32Array([127, 37, 127, 37]),
    cat: new Float32Array([2, 2]),
    month: new Float32Array([5, 18]),
    ids: new Uint32Array([20, 21]),
    temp: new Uint8Array([0, 0]),
  };
  const uniquePosCount = assignUniquePosIds(open, close);
  assert.equal(uniquePosCount, 2);
  const dataset = { open, close, uniquePosCount };
  const deduped = dedupedBinaryPoints(dataset, null, 0, 30, [2], [true, true]);
  assert.equal(deduped[0].length, 2);
  assert.equal(deduped[1].length, 1);
  assert.deepEqual([...deduped[0].sourceIndices], [0, 2]);
  assert.deepEqual([...deduped[1].sourceIndices], [0]);

  const locations = groupLocations([open, close], 0, 30, [2], null, [true, true]);
  let selection;
  const [openLayer, closeLayer] = businessLayers({
    map: null,
    regionId,
    points: {
      data: dataset,
      from: 0,
      currentMonth: 30,
      codes: [2],
      visibleKinds: [true, true],
      locations,
      overlappingLocations: [],
      binaryData: deduped,
    },
    regionSelectMode: false,
    biz: DEFAULT_LAYER_STYLES.biz,
    palette,
    pointOpacity: 1,
    showLocationCounts: false,
    extensions: [{}],
    onSelect: (...args) => {
      selection = args;
    },
  });
  assert.equal(openLayer.id, "region-events-seoul-0-deduped");
  assert.equal(closeLayer.id, "region-events-seoul-1-deduped");
  assert.equal(openLayer.props.extensions?.length ?? 0, 0);

  // Clicking deduped index 1 maps back to source index 2 (127.05, 37.05 -> id 12).
  assert.equal(openLayer.props.onClick({ index: 1, x: 4, y: 6 }), true);
  assert.deepEqual(selection[0], [12]);

  // Hovering deduped index 0 maps back to source index 0 (127, 37 -> ids [10, 11, 20, 21]).
  let hovered;
  const { onHover } = playbackPicking({
    map: null,
    regionId,
    data: dataset,
    locations,
    sourceIndices: deduped.map((d) => d.sourceIndices),
    onHoverLocation: (value) => {
      hovered = value;
    },
    setPlaying: () => {},
    setCard: () => {},
    setHoveredRegionId: () => {},
  });
  onHover({ picked: true, index: 1, layer: { id: "region-events-seoul-0-deduped" }, x: 1, y: 2 });
  assert.deepEqual(hovered.ids, [12]);
  onHover({ picked: true, index: 0, layer: { id: "region-events-seoul-1-deduped" }, x: 1, y: 2 });
  assert.deepEqual(hovered.ids, [10, 11, 20, 21]);
});
