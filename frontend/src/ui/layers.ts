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
export const DOCK_KEYS: DockKey[] = [
  "dong",
  "population",
  "sgis",
  "subway",
  "bus",
  "commercial",
  "roads",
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
