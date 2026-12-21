import type { ColorRamp, DongRamp, MapPalette, MarkColorKey, RGB } from "../lib/theme";
import type { LayerState } from "./layers";

export type DongPalette = "default" | "safe" | "mintRose" | "indigoAmber";
export type StatPalette = "blue" | "violet" | "emerald" | "amber" | "rose" | "gray";
export type BizPalette = "default" | "safe";
export type PoiShape =
  | "circle"
  | "rounded"
  | "square"
  | "diamond"
  | "triangle"
  | "inverted"
  | "pentagon"
  | "hexagon"
  | "star"
  | "plus";
export type PoiSize = "sm" | "md" | "lg";

export type FillStyleKey = "dong" | "population" | "landPrice" | "landZones" | "elevation";
export type PoiStyleKey = "schools" | "hospitals" | "markets" | "culture";
export type StyleTargetKey = FillStyleKey | PoiStyleKey | "biz";

export type DongStyle = { palette: DongPalette; statPalette: StatPalette; opacity: number };
export type StatFillStyle = { palette: StatPalette; opacity: number };
export type OpacityOnlyStyle = { opacity: number };
export type PoiStyle = { shape: PoiShape; color: MarkColorKey; size: PoiSize; showLabel: boolean };
export type BizStyle = {
  palette: BizPalette;
  size: PoiSize;
  showOpen: boolean;
  showClose: boolean;
};

export type SubwayStyle = { showLabel: boolean };

export type LayerStyles = {
  dong: DongStyle;
  population: StatFillStyle;
  landPrice: StatFillStyle;
  landZones: OpacityOnlyStyle;
  elevation: OpacityOnlyStyle;
  schools: PoiStyle;
  hospitals: PoiStyle;
  markets: PoiStyle;
  culture: PoiStyle;
  subway: SubwayStyle;
  biz: BizStyle;
  showLegend: boolean;
};

export const DEFAULT_LAYER_STYLES: LayerStyles = {
  dong: { palette: "default", statPalette: "blue", opacity: 0.75 },
  population: { palette: "blue", opacity: 0.75 },
  landPrice: { palette: "blue", opacity: 0.75 },
  landZones: { opacity: 0.5 },
  elevation: { opacity: 0.75 },
  schools: { shape: "diamond", color: "blue", size: "md", showLabel: true },
  hospitals: { shape: "square", color: "red", size: "md", showLabel: true },
  markets: { shape: "rounded", color: "amber", size: "md", showLabel: true },
  culture: { shape: "circle", color: "violet", size: "md", showLabel: true },
  subway: { showLabel: true },
  biz: { palette: "default", size: "md", showOpen: true, showClose: true },
  showLegend: true,
};

export const POI_STYLE_KEYS: PoiStyleKey[] = ["schools", "hospitals", "markets", "culture"];

export const POI_SHAPES: { key: PoiShape; label: string }[] = [
  { key: "circle", label: "원" },
  { key: "rounded", label: "둥근 네모" },
  { key: "square", label: "네모" },
  { key: "diamond", label: "마름모" },
  { key: "triangle", label: "삼각형" },
  { key: "inverted", label: "역삼각형" },
  { key: "pentagon", label: "오각형" },
  { key: "hexagon", label: "육각형" },
  { key: "star", label: "별" },
  { key: "plus", label: "십자" },
];

export const MARK_COLORS: { key: MarkColorKey; label: string; cssVar: string }[] = [
  { key: "blue", label: "파랑", cssVar: "var(--mark-blue)" },
  { key: "sky", label: "하늘", cssVar: "var(--mark-sky)" },
  { key: "indigo", label: "남색", cssVar: "var(--mark-indigo)" },
  { key: "violet", label: "보라", cssVar: "var(--mark-violet)" },
  { key: "purple", label: "자주", cssVar: "var(--mark-purple)" },
  { key: "pink", label: "분홍", cssVar: "var(--mark-pink)" },
  { key: "rose", label: "장미", cssVar: "var(--mark-rose)" },
  { key: "red", label: "빨강", cssVar: "var(--mark-red)" },
  { key: "orange", label: "주황", cssVar: "var(--mark-orange)" },
  { key: "amber", label: "호박", cssVar: "var(--mark-amber)" },
  { key: "yellow", label: "노랑", cssVar: "var(--mark-yellow)" },
  { key: "lime", label: "연두", cssVar: "var(--mark-lime)" },
  { key: "emerald", label: "초록", cssVar: "var(--mark-emerald)" },
  { key: "brown", label: "갈색", cssVar: "var(--mark-brown)" },
  { key: "slate", label: "회색", cssVar: "var(--mark-slate)" },
  { key: "ink", label: "대비", cssVar: "var(--mark-ink)" },
];

export const SIZE_OPTIONS: { key: PoiSize; label: string }[] = [
  { key: "sm", label: "작게" },
  { key: "md", label: "보통" },
  { key: "lg", label: "크게" },
];

export const POI_SIZE_SCALE: Record<PoiSize, number> = { sm: 0.8, md: 1, lg: 1.3 };
export const POI_LABEL_OFFSET: Record<PoiSize, number> = { sm: 0.75, md: 0.95, lg: 1.2 };
export const BIZ_SIZE_SCALE: Record<PoiSize, number> = { sm: 0.8, md: 1, lg: 1.3 };

export const POI_NAME_LABEL: Record<PoiStyleKey, string> = {
  schools: "학교",
  hospitals: "종합병원",
  markets: "전통시장",
  culture: "문화시설",
};

export const STYLE_TARGET_META: Record<StyleTargetKey, { title: string; section: string }> = {
  dong: { title: "동별 분석", section: "배경 지도" },
  population: { title: "인구", section: "배경 지도" },
  landPrice: { title: "공시지가", section: "배경 지도" },
  landZones: { title: "용도지역", section: "배경 지도" },
  elevation: { title: "고도", section: "배경 지도" },
  schools: { title: "학교", section: "주변 시설" },
  hospitals: { title: "종합병원", section: "주변 시설" },
  markets: { title: "전통시장", section: "주변 시설" },
  culture: { title: "문화시설", section: "주변 시설" },
  biz: { title: "개업·폐업 점", section: "표시" },
};

export function styleTargetTitle(target: StyleTargetKey): string {
  return STYLE_TARGET_META[target].title;
}

const STORAGE_KEY = "dn-layer-styles-v1";
const VALID_SHAPES = new Set<string>(POI_SHAPES.map((s) => s.key));
const VALID_COLORS = new Set<string>(MARK_COLORS.map((c) => c.key));
const VALID_SIZES = new Set<string>(SIZE_OPTIONS.map((s) => s.key));
const VALID_DONG_PALETTES = new Set<string>(["default", "safe", "mintRose", "indigoAmber"]);
const VALID_STAT_PALETTES = new Set<string>(["blue", "violet", "emerald", "amber", "rose", "gray"]);

function clampOpacity(value: unknown, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  const snapped = Math.round(value * 20) / 20;
  return Math.max(0.2, Math.min(1, snapped));
}

function parsePoiStyle(raw: unknown, fallback: PoiStyle): PoiStyle {
  if (!raw || typeof raw !== "object") return { ...fallback };
  const record = raw as Record<string, unknown>;
  return {
    shape: VALID_SHAPES.has(String(record.shape)) ? (record.shape as PoiShape) : fallback.shape,
    color: VALID_COLORS.has(String(record.color)) ? (record.color as MarkColorKey) : fallback.color,
    size: VALID_SIZES.has(String(record.size)) ? (record.size as PoiSize) : fallback.size,
    showLabel: typeof record.showLabel === "boolean" ? record.showLabel : fallback.showLabel,
  };
}

function parseStatFill(raw: unknown, fallback: StatFillStyle): StatFillStyle {
  if (!raw || typeof raw !== "object") return { ...fallback };
  const record = raw as Record<string, unknown>;
  return {
    palette: VALID_STAT_PALETTES.has(String(record.palette))
      ? (record.palette as StatPalette)
      : fallback.palette,
    opacity: clampOpacity(record.opacity, fallback.opacity),
  };
}

export function parseLayerStyles(raw: unknown): LayerStyles {
  if (!raw || typeof raw !== "object") return cloneDefaultStyles();
  const r = raw as Record<string, unknown>;
  const dongRaw = r.dong as Record<string, unknown> | undefined;
  const zonesRaw = r.landZones as Record<string, unknown> | undefined;
  const elevRaw = r.elevation as Record<string, unknown> | undefined;
  const subwayRaw = r.subway as Record<string, unknown> | undefined;
  const bizRaw = r.biz as Record<string, unknown> | undefined;

  return {
    dong: {
      palette: VALID_DONG_PALETTES.has(String(dongRaw?.palette))
        ? (dongRaw?.palette as DongPalette)
        : DEFAULT_LAYER_STYLES.dong.palette,
      statPalette: VALID_STAT_PALETTES.has(String(dongRaw?.statPalette))
        ? (dongRaw?.statPalette as StatPalette)
        : DEFAULT_LAYER_STYLES.dong.statPalette,
      opacity: clampOpacity(dongRaw?.opacity, DEFAULT_LAYER_STYLES.dong.opacity),
    },
    population: parseStatFill(r.population, DEFAULT_LAYER_STYLES.population),
    landPrice: parseStatFill(r.landPrice, DEFAULT_LAYER_STYLES.landPrice),
    landZones: {
      opacity: clampOpacity(zonesRaw?.opacity, DEFAULT_LAYER_STYLES.landZones.opacity),
    },
    elevation: {
      opacity: clampOpacity(elevRaw?.opacity, DEFAULT_LAYER_STYLES.elevation.opacity),
    },
    schools: parsePoiStyle(r.schools, DEFAULT_LAYER_STYLES.schools),
    hospitals: parsePoiStyle(r.hospitals, DEFAULT_LAYER_STYLES.hospitals),
    markets: parsePoiStyle(r.markets, DEFAULT_LAYER_STYLES.markets),
    culture: parsePoiStyle(r.culture, DEFAULT_LAYER_STYLES.culture),
    subway: {
      showLabel:
        typeof subwayRaw?.showLabel === "boolean"
          ? subwayRaw.showLabel
          : DEFAULT_LAYER_STYLES.subway.showLabel,
    },
    biz: {
      palette: bizRaw?.palette === "safe" ? "safe" : "default",
      size: VALID_SIZES.has(String(bizRaw?.size)) ? (bizRaw?.size as PoiSize) : "md",
      showOpen:
        typeof bizRaw?.showOpen === "boolean"
          ? bizRaw.showOpen
          : DEFAULT_LAYER_STYLES.biz.showOpen,
      showClose:
        typeof bizRaw?.showClose === "boolean"
          ? bizRaw.showClose
          : DEFAULT_LAYER_STYLES.biz.showClose,
    },
    showLegend:
      typeof r.showLegend === "boolean" ? r.showLegend : DEFAULT_LAYER_STYLES.showLegend,
  };
}

export function cloneDefaultStyles(): LayerStyles {
  return {
    dong: { ...DEFAULT_LAYER_STYLES.dong },
    population: { ...DEFAULT_LAYER_STYLES.population },
    landPrice: { ...DEFAULT_LAYER_STYLES.landPrice },
    landZones: { ...DEFAULT_LAYER_STYLES.landZones },
    elevation: { ...DEFAULT_LAYER_STYLES.elevation },
    schools: { ...DEFAULT_LAYER_STYLES.schools },
    hospitals: { ...DEFAULT_LAYER_STYLES.hospitals },
    markets: { ...DEFAULT_LAYER_STYLES.markets },
    culture: { ...DEFAULT_LAYER_STYLES.culture },
    subway: { ...DEFAULT_LAYER_STYLES.subway },
    biz: { ...DEFAULT_LAYER_STYLES.biz },
    showLegend: DEFAULT_LAYER_STYLES.showLegend,
  };
}

export function loadLayerStyles(): LayerStyles {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return cloneDefaultStyles();
    return parseLayerStyles(JSON.parse(stored));
  } catch {
    return cloneDefaultStyles();
  }
}

export function saveLayerStyles(styles: LayerStyles): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(styles));
  } catch {
    /* ignore storage quota / private mode errors */
  }
}

export function isDefaultLayerStyle(styles: LayerStyles, key: StyleTargetKey): boolean {
  const cur = styles[key];
  const def = DEFAULT_LAYER_STYLES[key];
  return JSON.stringify(cur) === JSON.stringify(def);
}

export function isAllDefaultStyles(styles: LayerStyles): boolean {
  return (Object.keys(DEFAULT_LAYER_STYLES) as (keyof LayerStyles)[]).every(
    (key) => JSON.stringify(styles[key]) === JSON.stringify(DEFAULT_LAYER_STYLES[key]),
  );
}

/** Returns the label of another enabled POI layer that shares the exact same shape and color. */
export function findPoiConflict(
  styles: LayerStyles,
  layers: LayerState,
  key: PoiStyleKey,
): string | null {
  const mine = styles[key];
  for (const other of POI_STYLE_KEYS) {
    if (other === key || !layers[other]) continue;
    const theirs = styles[other];
    if (theirs.shape === mine.shape && theirs.color === mine.color) {
      return POI_NAME_LABEL[other];
    }
  }
  return null;
}

export function resolveDongRamp(palette: MapPalette, style: DongStyle): DongRamp {
  if (style.palette === "safe") return palette.dongSafe;
  if (style.palette === "mintRose") return palette.dongMintRose;
  if (style.palette === "indigoAmber") return palette.dongIndigoAmber;
  return palette.dong;
}

export function resolveStatRamp(
  palette: MapPalette,
  style: { palette: StatPalette } | StatPalette,
): ColorRamp {
  const key = typeof style === "string" ? style : style.palette;
  if (key === "violet") return palette.statViolet;
  if (key === "emerald") return palette.statEmerald;
  if (key === "amber") return palette.statAmber;
  if (key === "rose") return palette.statRose;
  if (key === "gray") return palette.statGray;
  return palette.stat;
}

export function resolveBizColors(
  palette: MapPalette,
  style: BizStyle,
): { open: RGB; close: RGB; closeInk: RGB } {
  if (style.palette === "safe") {
    return {
      open: palette.openSafe,
      close: palette.closeSafe,
      closeInk: palette.closeSafe,
    };
  }
  return { open: palette.open, close: palette.close, closeInk: palette.closeInk };
}

export function formatOpacityPct(opacity: number): string {
  return `${Math.round(opacity * 100)}%`;
}
