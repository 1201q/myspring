import type { RankTab } from "../ui/RankPanel";
import {
  DEFAULT_LAYERS,
  FILL_KEYS,
  LEGEND_KEYS,
  toggleLayerState,
  type LayerState,
  type LayerKey,
  type FillKey,
  type DockKey,
} from "../ui/layers.ts";

type Panel = "layer" | "rank";
type Layout = { layerOpen: boolean; rankOpen: boolean; sheet: Panel | null };
type LayoutAction =
  | { type: "desktop"; panel: Panel; open: boolean; width: number }
  | { type: "mobile"; panel: Panel; open: boolean }
  | { type: "narrow" };

export const DUAL_PANEL_WIDTH = 1160;
export function initialLayout(width: number): Layout {
  return { layerOpen: width > 760, rankOpen: width >= DUAL_PANEL_WIDTH, sheet: null };
}

export function panelReducer(state: Layout, action: LayoutAction): Layout {
  switch (action.type) {
    case "mobile":
      // A delayed close from one sheet must not dismiss the other one.
      if (!action.open && state.sheet !== action.panel) return state;
      return { ...state, sheet: action.open ? action.panel : null };
    case "narrow":
      return state.layerOpen && state.rankOpen ? { ...state, rankOpen: false } : state;
    case "desktop": {
      const exclusive = action.open && action.width < DUAL_PANEL_WIDTH;
      return action.panel === "layer"
        ? { ...state, layerOpen: action.open, rankOpen: exclusive ? false : state.rankOpen }
        : { ...state, rankOpen: action.open, layerOpen: exclusive ? false : state.layerOpen };
    }
  }
}

type Layers = { layers: LayerState; dockTab: DockKey | null };
type LayerAction =
  | { type: "toggle"; key: LayerKey }
  | { type: "fill"; key: FillKey | null }
  | { type: "tab"; key: DockKey }
  | { type: "reset" };

export const initialLayers: Layers = { layers: DEFAULT_LAYERS, dockTab: null };

export function layerReducer(state: Layers, action: LayerAction): Layers {
  switch (action.type) {
    case "reset":
      return initialLayers;
    case "tab":
      return { ...state, dockTab: action.key };
    case "fill": {
      const { key } = action;
      if (key !== null)
        return {
          layers: state.layers[key] ? state.layers : toggleLayerState(state.layers, key),
          dockTab: key,
        };
      const layers = { ...state.layers };
      for (const fill of FILL_KEYS) layers[fill] = false;
      return { ...state, layers };
    }
    case "toggle": {
      const layers = toggleLayerState(state.layers, action.key);
      const tab = LEGEND_KEYS.find((key) => key === action.key);
      return { layers, dockTab: tab && layers[tab] ? tab : state.dockTab };
    }
  }
}

export function legendTabs({ layers, dockTab }: Layers) {
  const dockTabs = LEGEND_KEYS.filter((key) => layers[key]);
  const activeDockTab = dockTab && dockTabs.includes(dockTab) ? dockTab : (dockTabs.at(-1) ?? null);

  return { dockTabs, activeDockTab };
}

export function rankingTabs(layers: LayerState, stationRank: boolean, rankTab: RankTab) {
  const rankTabs: RankTab[] = [
    "biz",
    ...(layers.dong ? (["dong"] as const) : []),
    ...(layers.subway && stationRank ? (["station"] as const) : []),
    ...(layers.commercialRent ? (["market"] as const) : []),
  ];
  const activeRankTab = rankTabs.includes(rankTab) ? rankTab : "biz";

  return { rankTabs, activeRankTab };
}
