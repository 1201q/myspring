import type { LucideIcon } from "lucide-react";
import {
  Building2,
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
// Panel order follows this list. Legend order is independent of the fill picker.
export const LAYER_DEFINITIONS = [
  { key: "dong", group: "fill", label: "동별", title: "동별 분석", icon: MapIcon, legend: 1 },
  { key: "population", group: "fill", label: "인구", icon: Users, legend: 2 },
  { key: "landPrice", group: "fill", label: "공시지가", icon: CircleDollarSign, legend: 5 },
  { key: "landZones", group: "fill", label: "용도지역", icon: ScanLine, legend: 4 },
  { key: "elevation", group: "fill", label: "고도", icon: Mountain, legend: 3 },
  {
    key: "commercialRent",
    group: "overlay",
    label: "상권·임대료",
    title: "상가 임대료·공실률",
    icon: Store,
    legend: 6,
  },
  {
    key: "subway",
    group: "overlay",
    label: "지하철",
    title: "지하철 노선",
    icon: TrainFront,
    legend: 7,
  },
  {
    key: "apartments",
    group: "overlay",
    label: "아파트",
    title: "아파트 단지",
    icon: Building2,
    legend: 8,
  },
  { key: "schools", group: "poi", label: "학교", title: "학교 위치", icon: School },
  { key: "hospitals", group: "poi", label: "종합병원", icon: Hospital },
  { key: "markets", group: "poi", label: "전통시장", icon: ShoppingBasket },
  { key: "culture", group: "poi", label: "문화시설", icon: Landmark },
  { key: "rank", group: "display", label: "리포트 패널", icon: ListOrdered, defaultOn: true },
  { key: "temporary", group: "display", label: "한시·단기 포함", icon: CalendarClock },
] as const;

type Definition = (typeof LAYER_DEFINITIONS)[number];
export type LayerKey = Definition["key"];
export type LayerSection = Definition["group"];
export type DockKey = Exclude<Definition, { group: "display" }>["key"];
export type LayerState = Record<LayerKey, boolean>;

function byKey<T>(value: (item: Definition) => T): Record<LayerKey, T> {
  return Object.fromEntries(LAYER_DEFINITIONS.map((item) => [item.key, value(item)])) as Record<
    LayerKey,
    T
  >;
}

export const DEFAULT_LAYERS = byKey<boolean>((item) => "defaultOn" in item && item.defaultOn);
export const LAYER_LABEL = byKey((item) => ("title" in item ? item.title : item.label));
export const LAYER_ICON = byKey<LucideIcon>((item) => item.icon);
export const DOCK_LABEL = LAYER_LABEL;
export const LEGEND_TAB_LABEL = byKey((item) => item.label);
export const FILL_ITEMS = LAYER_DEFINITIONS.filter((item) => item.group === "fill");
export const POI_ITEMS = LAYER_DEFINITIONS.filter((item) => item.group === "poi");
export const OVERLAY_ITEMS = LAYER_DEFINITIONS.filter((item) => item.group === "overlay");
export const FILL_KEYS = FILL_ITEMS.map((item) => item.key);
export type FillKey = (typeof FILL_KEYS)[number];
export type PoiKey = (typeof POI_ITEMS)[number]["key"];
export const LEGEND_KEYS: DockKey[] = LAYER_DEFINITIONS.filter((item) => "legend" in item)
  .sort((a, b) => a.legend - b.legend)
  .map((item) => item.key);
export const DOCK_KEYS: DockKey[] = [...LEGEND_KEYS, ...POI_ITEMS.map((item) => item.key)];

export function isFillKey(key: LayerKey): key is FillKey {
  return FILL_KEYS.some((fill) => key === fill);
}

export function toggleLayerState(layers: LayerState, key: LayerKey): LayerState {
  const on = !layers[key];
  const next = { ...layers, [key]: on };
  if (on && isFillKey(key)) for (const other of FILL_KEYS) if (other !== key) next[other] = false;
  return next;
}

export function countActiveMapLayers(layers: LayerState): number {
  return (
    Number(FILL_KEYS.some((key) => layers[key])) +
    DOCK_KEYS.filter((key) => !isFillKey(key) && layers[key]).length
  );
}

export function isDefaultLayers(layers: LayerState): boolean {
  return LAYER_DEFINITIONS.every(({ key }) => layers[key] === DEFAULT_LAYERS[key]);
}
