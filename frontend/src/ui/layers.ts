/** Map layers the user can switch on from the layer sheet. */
export type LayerKey =
  "dong" | "population" | "sgis" | "subway" | "bus" | "commercial" | "roads" | "rank";
/** Layers that bring a tab into the info dock when on. */
export type DockKey = Exclude<LayerKey, "rank">;
export type LayerState = Record<LayerKey, boolean>;

export const DEFAULT_LAYERS: LayerState = {
  dong: false,
  subway: false,
  bus: false,
  population: false,
  sgis: false,
  commercial: false,
  roads: false,
  rank: true,
};
/** Layers that paint areas with colour. Only one is on at a time (layer sheet radio group). */
export const FILL_KEYS: LayerKey[] = ["dong", "population", "sgis"];
/** Line and point layers drawn on top; any number can be on. */
export const OVERLAY_KEYS: LayerKey[] = ["commercial", "roads", "subway", "bus"];

/** Turns a layer on or off; turning a fill layer on turns the other fill layers off. */
export function toggleLayerState(layers: LayerState, key: LayerKey): LayerState {
  const on = !layers[key];
  const next = { ...layers, [key]: on };
  if (on && FILL_KEYS.includes(key))
    for (const other of FILL_KEYS) if (other !== key) next[other] = false;
  return next;
}
/** Dock tab order: fill layers, then overlays (design system: InfoDock). */
export const DOCK_KEYS: DockKey[] = [
  "dong",
  "population",
  "sgis",
  "commercial",
  "roads",
  "subway",
  "bus",
];
export const DOCK_LABEL: Record<DockKey, string> = {
  dong: "동별 증감",
  subway: "지하철 노선",
  bus: "버스정류장",
  commercial: "상권 영역",
  roads: "상권 길",
  population: "인구·세대",
  sgis: "SGIS 통계",
};
