// Map-layer colors per theme, mirrored from src/styles/tokens.css (the design system's tokens.json).
// deck.gl and MapLibre paint properties cannot read CSS variables, so the values live here as well.
import type { LayerSpecification } from "maplibre-gl";

export type Theme = "light" | "dark";
type RGB = [number, number, number];
type ColorRamp = [RGB, RGB, RGB, RGB, RGB];

export type MapPalette = {
  open: RGB;
  close: RGB;
  closeInk: RGB;
  accent: RGB;
  accentHex: string;
  schoolHex: string;
  universityHex: string;
  mapLand: RGB;
  mapLandHex: string;
  inkHex: string;
  inkMutedHex: string;
  inkSubtleHex: string;
  selected: RGB;
  onSelected: RGB;
  dongStroke: RGB;
  /** neg-3, neg-2, neg-1, even, pos-1, pos-2, pos-3 */
  dong: [RGB, RGB, RGB, RGB, RGB, RGB, RGB];
  dongEmpty: [number, number, number, number];
  stat: ColorRamp;
  landPrice: ColorRamp;
  commercialRent: ColorRamp;
  cultureHex: string;
  hospitalHex: string;
  tertiaryHospitalHex: string;
  marketHex: string;
  statDown: [RGB, RGB, RGB];
};

const DARK_LAND_PRICE: ColorRamp = [
  [28, 42, 64],
  [33, 64, 110],
  [37, 90, 163],
  [43, 111, 212],
  [49, 130, 246],
];

const LIGHT_LAND_PRICE: ColorRamp = [
  [237, 242, 248],
  [199, 219, 242],
  [139, 180, 232],
  [69, 127, 214],
  [29, 78, 216],
];

export const MAP_PALETTE: Record<Theme, MapPalette> = {
  dark: {
    open: [21, 196, 126],
    close: [240, 68, 82],
    closeInk: [246, 101, 112],
    accent: [49, 130, 246],
    accentHex: "#3182f6",
    schoolHex: "#3b82f6",
    universityHex: "#3b82f6",
    mapLand: [23, 23, 28],
    mapLandHex: "#17171c",
    inkHex: "#f2f4f6",
    inkMutedHex: "#9e9ea4",
    inkSubtleHex: "#7e7e87",
    selected: [242, 244, 246],
    onSelected: [23, 23, 28],
    dongStroke: [23, 23, 28],
    dong: [
      [240, 68, 82],
      [166, 58, 69],
      [91, 45, 52],
      [51, 51, 61],
      [30, 70, 57],
      [24, 128, 91],
      [21, 196, 126],
    ],
    dongEmpty: [110, 125, 133, 26],
    stat: [
      [43, 36, 56],
      [71, 53, 95],
      [107, 74, 142],
      [151, 103, 191],
      [199, 146, 238],
    ],
    landPrice: DARK_LAND_PRICE,
    commercialRent: [
      [66, 49, 23],
      [111, 76, 22],
      [166, 113, 17],
      [220, 164, 36],
      [255, 223, 110],
    ],
    cultureHex: "#8b5cf6",
    hospitalHex: "#ef4444",
    tertiaryHospitalHex: "#ef4444",
    marketHex: "#f59e0b",
    statDown: [
      [37, 37, 45],
      [60, 60, 71],
      [98, 98, 108],
    ],
  },
  light: {
    open: [11, 158, 130],
    close: [223, 82, 41],
    closeInk: [189, 62, 26],
    accent: [37, 99, 235],
    accentHex: "#2563eb",
    schoolHex: "#3b82f6",
    universityHex: "#3b82f6",
    mapLand: [243, 242, 238],
    mapLandHex: "#f3f2ee",
    inkHex: "#111827",
    inkMutedHex: "#4b5563",
    inkSubtleHex: "#87909c",
    selected: [17, 24, 39],
    onSelected: [255, 255, 255],
    dongStroke: [243, 242, 238],
    dong: [
      [196, 98, 31],
      [233, 154, 99],
      [244, 210, 184],
      [200, 206, 207],
      [179, 227, 216],
      [92, 194, 174],
      [11, 143, 122],
    ],
    dongEmpty: [110, 125, 133, 26],
    stat: [
      [235, 227, 243],
      [211, 191, 230],
      [179, 146, 211],
      [140, 98, 184],
      [99, 57, 154],
    ],
    landPrice: LIGHT_LAND_PRICE,
    commercialRent: [
      [255, 241, 194],
      [252, 215, 123],
      [231, 171, 48],
      [180, 115, 9],
      [117, 68, 4],
    ],
    cultureHex: "#8b5cf6",
    hospitalHex: "#ef4444",
    tertiaryHospitalHex: "#ef4444",
    marketHex: "#f59e0b",
    statDown: [
      [221, 226, 229],
      [179, 190, 197],
      [127, 143, 153],
    ],
  },
};

/** Fill opacity (0–255) for statistics fills, as for dong fills; dots are drawn above. */
export const STAT_ALPHA = 184;

export function mutedBasemapPaint(layer: LayerSpecification, theme: Theme) {
  if (
    layer.type === "line" &&
    ["transportation", "aeroway"].includes(layer["source-layer"] ?? "")
  ) {
    const casing = layer.id.endsWith("_casing");
    const local = layer.id === "highway_minor" || layer.id === "highway_path";
    return {
      "line-color": theme === "light" ? "#6b7280" : "#2c2c35",
      "line-opacity": casing ? 0.12 : local ? 0.25 : 0.37,
    };
  }
  if (layer.id === "boundary_province_halo") return { "line-opacity": 0.24 };
  if (layer.id === "highway-name-major") return { "text-opacity": 0.62 };
  if (layer.type === "fill" && (layer.id === "building" || layer.id === "road_area_pier")) {
    return { "fill-opacity": 0.32 };
  }
  return undefined;
}

/**
 * Colours for a number of ordered classes, spread evenly over the five stat stops (linear RGB
 * interpolation). Each metric keeps its own class count while map and legend stay identical.
 */
export function statClasses(count: number, ramp: ColorRamp): RGB[] {
  return Array.from({ length: count }, (_, index) => {
    const at = count === 1 ? 4 : (index * 4) / (count - 1);
    const low = Math.floor(at);
    const high = Math.min(4, low + 1);
    const t = at - low;
    const a = ramp[low];
    const b = ramp[high];
    return [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t)) as RGB;
  });
}

export function statChange(value: number, strength: number, palette: MapPalette): RGB {
  if (value === 0) return palette.dong[3];
  const step = strength > 0.66 ? 2 : strength > 0.33 ? 1 : 0;
  return value < 0
    ? palette.statDown[step]
    : [palette.stat[1], palette.stat[2], palette.stat[4]][step];
}

export const rgb = ([r, g, b]: RGB) => `rgb(${r}, ${g}, ${b})`;
