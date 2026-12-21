import assert from "node:assert/strict";
import test from "node:test";
import {
  initialLayout,
  panelReducer,
  initialLayers,
  layerReducer,
  legendTabs,
  rankingTabs,
} from "./panelState.ts";

test("화면 너비에 따라 모바일, 단일 패널, 양쪽 패널의 초기 상태가 구분된다", () => {
  assert.deepEqual(initialLayout(760), { layerOpen: false, rankOpen: false, sheet: null });
  for (const width of [761, 1159])
    assert.deepEqual(initialLayout(width), { layerOpen: true, rankOpen: false, sheet: null });
  assert.deepEqual(initialLayout(1160), { layerOpen: true, rankOpen: true, sheet: null });
});

test("좁은 데스크톱에서는 마지막으로 연 패널만 유지하고 축소 시 레이어를 우선한다", () => {
  const open = (state, panel, width) =>
    panelReducer(state, { type: "desktop", panel, open: true, width });
  const rank = open(initialLayout(900), "rank", 900);
  assert.deepEqual(rank, { layerOpen: false, rankOpen: true, sheet: null });
  assert.deepEqual(open(rank, "layer", 900), initialLayout(900));
  const both = open(rank, "layer", 1160);
  assert.deepEqual(both, initialLayout(1160));
  assert.deepEqual(panelReducer(both, { type: "narrow" }), initialLayout(1159));
  assert.deepEqual(panelReducer(rank, { type: "narrow" }), rank);
});

test("모바일 시트 전환 후 이전 시트의 닫기 요청이 새 시트를 닫지 않는다", () => {
  const change = (state, panel, open) => panelReducer(state, { type: "mobile", panel, open });
  const initial = initialLayout(1280);
  const layer = change(initial, "layer", true);
  const rank = change(layer, "rank", true);
  assert.equal(rank.sheet, "rank");
  assert.equal(change(rank, "layer", false).sheet, "rank");
  assert.deepEqual(change(rank, "rank", false), initial);
  assert.deepEqual(change(rank, "layer", true), layer);
});

test("배경 교체와 겹쳐 보기 전환 시 범례가 활성 레이어를 따르고 초기화로 복원된다", () => {
  const fill = (state, key) => layerReducer(state, { type: "fill", key });
  const toggle = (state, key) => layerReducer(state, { type: "toggle", key });
  let state = toggle(fill(initialLayers, "dong"), "subway");
  assert.equal(legendTabs(state).activeDockTab, "subway");
  state = fill(state, "population");
  assert.equal(state.layers.dong, false);
  assert.deepEqual(legendTabs(state), {
    dockTabs: ["population", "subway"],
    activeDockTab: "population",
  });
  state = toggle(state, "schools");
  assert.equal(legendTabs(state).activeDockTab, "population");
  state = layerReducer(state, { type: "tab", key: "subway" });
  assert.equal(legendTabs(state).activeDockTab, "subway");
  state = toggle(state, "subway");
  assert.equal(legendTabs(state).activeDockTab, "population");
  state = fill(state, null);
  assert.equal(legendTabs(state).activeDockTab, null);
  assert.equal(state.layers.schools, true);
  assert.deepEqual(layerReducer(state, { type: "reset" }), initialLayers);
});

test("지하철 순위 데이터나 선택 레이어가 사라지면 업종 탭으로 돌아간다", () => {
  const layers = { ...initialLayers.layers, dong: true, subway: true, commercialRent: true };
  assert.deepEqual(rankingTabs(layers, true, "station"), {
    rankTabs: ["biz", "dong", "station", "market"],
    activeRankTab: "station",
  });
  assert.equal(rankingTabs(layers, false, "station").activeRankTab, "biz");
  assert.equal(rankingTabs(initialLayers.layers, true, "dong").activeRankTab, "biz");
});
