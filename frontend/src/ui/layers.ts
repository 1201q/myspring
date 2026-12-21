import type { LucideIcon } from "lucide-react";
import {
  CalendarClock,
  CircleDollarSign,
  Hospital,
  Landmark,
  ListOrdered,
  Map as MapIcon,
  Mountain,
  ScanLine,
  School,
  ShoppingBasket,
  Store,
  TrainFront,
  Users,
} from "lucide-react";
/** Map layers the user can switch on from the layer sheet. */
export type LayerKey =
  | "dong"
  | "population"
  | "elevation"
  | "landZones"
  | "landPrice"
  | "commercialRent"
  | "subway"
  | "schools"
  | "hospitals"
  | "markets"
  | "culture"
  | "rank"
  | "temporary";
/** Layers that bring a tab into the info dock when on. */
export type DockKey = Exclude<LayerKey, "rank" | "temporary">;
export type LayerState = Record<LayerKey, boolean>;

export const DEFAULT_LAYERS: LayerState = {
  dong: false,
  population: false,
  elevation: false,
  landZones: false,
  landPrice: false,
  commercialRent: false,
  subway: false,
  schools: false,
  hospitals: false,
  markets: false,
  culture: false,
  rank: true,
  temporary: false,
};
/** Mutually exclusive background layers in the layer sheet. */
export const FILL_KEYS: LayerKey[] = ["dong", "population", "elevation", "landZones", "landPrice"];
/** Turns a layer on or off; turning a fill layer on turns the other fill layers off. */
export function toggleLayerState(layers: LayerState, key: LayerKey): LayerState {
  const on = !layers[key];
  const next = { ...layers, [key]: on };
  if (on && FILL_KEYS.includes(key))
    for (const other of FILL_KEYS) if (other !== key) next[other] = false;
  return next;
}
/** Dock tab order: fill layers, then overlays (design system: InfoDock / Legend). */
export const DOCK_KEYS: DockKey[] = [
  "dong",
  "population",
  "elevation",
  "landZones",
  "landPrice",
  "commercialRent",
  "subway",
  "schools",
  "hospitals",
  "markets",
  "culture",
];
/** Layers that appear in the frameless bottom-left Legend (POI layers do not show a legend). */
export const LEGEND_KEYS: DockKey[] = [
  "dong",
  "population",
  "elevation",
  "landZones",
  "landPrice",
  "commercialRent",
  "subway",
];
export const LEGEND_TAB_LABEL: Partial<Record<DockKey, string>> = {
  dong: "동별",
  population: "인구",
  elevation: "고도",
  landZones: "용도지역",
  landPrice: "공시지가",
  commercialRent: "상권·임대료",
  subway: "지하철",
};
export const DOCK_LABEL: Record<DockKey, string> = {
  dong: "동별 분석",
  population: "인구",
  elevation: "고도",
  landZones: "용도지역",
  landPrice: "공시지가",
  commercialRent: "상가 임대료·공실률",
  subway: "지하철 노선",
  schools: "학교 위치",
  hospitals: "종합병원",
  markets: "전통시장",
  culture: "문화시설",
};

export const LAYER_LABEL: Record<LayerKey, string> = {
  ...DOCK_LABEL,
  rank: "순위 패널",
  temporary: "한시·단기 포함",
};
/** One icon per layer, shared by the layer sheet, the legend dock and map cards. */
export const LAYER_ICON: Record<LayerKey, LucideIcon> = {
  dong: MapIcon,
  population: Users,
  elevation: Mountain,
  landZones: ScanLine,
  landPrice: CircleDollarSign,
  commercialRent: Store,
  subway: TrainFront,
  schools: School,
  hospitals: Hospital,
  markets: ShoppingBasket,
  culture: Landmark,
  rank: ListOrdered,
  temporary: CalendarClock,
};
