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

export const MAP_PALETTE: Record<Theme, MapPalette> = {
  dark: {
    open: [65, 207, 182],
    close: [244, 166, 107],
    closeInk: [246, 177, 130],
    accent: [138, 180, 255],
    accentHex: "#8ab4ff",
    universityHex: "#b4f568",
    mapLand: [15, 20, 23],
    mapLandHex: "#0f1417",
    inkHex: "#eef3f1",
    inkMutedHex: "#a3b1ad",
    inkSubtleHex: "#808e8a",
    selected: [238, 243, 241],
    onSelected: [15, 20, 23],
    dongStroke: [15, 20, 23],
    dong: [
      [242, 154, 92],
      [176, 106, 59],
      [94, 65, 48],
      [76, 86, 90],
      [29, 90, 81],
      [31, 158, 138],
      [47, 212, 184],
    ],
    dongEmpty: [110, 125, 133, 26],
    stat: [
      [43, 36, 56],
      [71, 53, 95],
      [107, 74, 142],
      [151, 103, 191],
      [199, 146, 238],
    ],
    landPrice: [
      [19, 43, 57],
      [22, 73, 97],
      [27, 112, 145],
      [44, 161, 195],
      [108, 219, 243],
    ],
    commercialRent: [
      [66, 49, 23],
      [111, 76, 22],
      [166, 113, 17],
      [220, 164, 36],
      [255, 223, 110],
    ],
    cultureHex: "#ff7999",
    hospitalHex: "#ff6b6b",
    tertiaryHospitalHex: "#ff3b5c",
    marketHex: "#f5c542",
    statDown: [
      [42, 50, 56],
      [70, 83, 92],
      [111, 130, 144],
    ],
  },
  light: {
    open: [19, 161, 137],
    close: [224, 122, 53],
    closeInk: [180, 83, 17],
    accent: [47, 107, 219],
    accentHex: "#2f6bdb",
    universityHex: "#447500",
    mapLand: [236, 238, 234],
    mapLandHex: "#eceeea",
    inkHex: "#0f1a17",
    inkMutedHex: "#4f5d58",
    inkSubtleHex: "#64716d",
    selected: [15, 26, 23],
    onSelected: [255, 255, 255],
    dongStroke: [255, 255, 255],
    dong: [
      [196, 98, 31],
      [233, 154, 99],
      [244, 210, 184],
      [195, 202, 203],
      [179, 227, 216],
      [92, 194, 174],
      [14, 143, 124],
    ],
    dongEmpty: [110, 125, 133, 26],
    stat: [
      [235, 227, 243],
      [211, 191, 230],
      [179, 146, 211],
      [140, 98, 184],
      [99, 57, 154],
    ],
    landPrice: [
      [214, 241, 247],
      [158, 217, 232],
      [82, 177, 207],
      [22, 126, 164],
      [5, 77, 113],
    ],
    commercialRent: [
      [255, 241, 194],
      [252, 215, 123],
      [231, 171, 48],
      [180, 115, 9],
      [117, 68, 4],
    ],
    cultureHex: "#c52151",
    hospitalHex: "#d93025",
    tertiaryHospitalHex: "#9b111e",
    marketHex: "#c27803",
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
      "line-color": theme === "light" ? "#5d6c61" : "#313f39",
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
