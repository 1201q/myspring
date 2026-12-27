// Map-layer colors per theme, mirrored from src/styles/tokens.css (the design system's tokens.json).
// deck.gl and MapLibre paint properties cannot read CSS variables, so the values live here as well.
import type { LayerSpecification } from "maplibre-gl";

export type Theme = "light" | "dark";
export type RGB = [number, number, number];
export type ColorRamp = [RGB, RGB, RGB, RGB, RGB];
export type DongRamp = [RGB, RGB, RGB, RGB, RGB, RGB, RGB];
export type MarkColorKey =
  | "blue"
  | "sky"
  | "indigo"
  | "violet"
  | "purple"
  | "pink"
  | "rose"
  | "red"
  | "orange"
  | "amber"
  | "yellow"
  | "lime"
  | "emerald"
  | "brown"
  | "slate"
  | "ink";

export type MapPalette = {
  open: RGB;
  close: RGB;
  closeInk: RGB;
  openSafe: RGB;
  closeSafe: RGB;
  accent: RGB;
  accentHex: string;
  /** 강조색 글자. CSS `--accent-ink`와 같은 값. */
  accentInkHex: string;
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
  dong: DongRamp;
  dongSafe: DongRamp;
  dongMintRose: DongRamp;
  dongIndigoAmber: DongRamp;
  dongEmpty: [number, number, number, number];
  stat: ColorRamp;
  statViolet: ColorRamp;
  statEmerald: ColorRamp;
  statAmber: ColorRamp;
  statRose: ColorRamp;
  statGray: ColorRamp;
  landPrice: ColorRamp;
  commercialRent: ColorRamp;
  cultureHex: string;
  hospitalHex: string;
  tertiaryHospitalHex: string;
  marketHex: string;
  mark: Record<MarkColorKey, string>;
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
    open: [34, 195, 160],
    close: [242, 118, 62],
    closeInk: [247, 143, 94],
    openSafe: [77, 155, 245],
    closeSafe: [240, 140, 46],
    accent: [49, 130, 246],
    accentHex: "#3182f6",
    accentInkHex: "#64a8ff",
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
      [242, 118, 62],
      [168, 83, 46],
      [90, 51, 38],
      [51, 51, 61],
      [28, 70, 64],
      [23, 133, 113],
      [34, 195, 160],
    ],
    dongSafe: [
      [240, 140, 46],
      [168, 97, 31],
      [90, 58, 31],
      [51, 51, 61],
      [31, 53, 80],
      [42, 95, 158],
      [77, 155, 245],
    ],
    dongMintRose: [
      [240, 86, 125],
      [168, 59, 88],
      [89, 37, 53],
      [51, 51, 61],
      [28, 71, 56],
      [26, 138, 99],
      [41, 207, 150],
    ],
    dongIndigoAmber: [
      [245, 166, 35],
      [173, 115, 27],
      [92, 65, 25],
      [51, 51, 61],
      [40, 43, 87],
      [70, 77, 176],
      [110, 119, 247],
    ],
    dongEmpty: [110, 125, 133, 26],
    stat: DARK_LAND_PRICE,
    statViolet: [
      [42, 33, 64],
      [63, 47, 110],
      [91, 67, 163],
      [122, 91, 212],
      [154, 124, 246],
    ],
    statEmerald: [
      [20, 46, 39],
      [25, 77, 63],
      [31, 114, 92],
      [37, 157, 125],
      [46, 201, 159],
    ],
    statAmber: [
      [54, 36, 20],
      [91, 58, 25],
      [140, 86, 30],
      [194, 118, 34],
      [245, 158, 11],
    ],
    statRose: [
      [56, 25, 36],
      [97, 36, 58],
      [148, 50, 84],
      [201, 68, 113],
      [244, 98, 146],
    ],
    statGray: [
      [38, 38, 46],
      [58, 58, 69],
      [86, 86, 99],
      [124, 124, 138],
      [169, 169, 182],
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
    mark: {
      blue: "#3b82f6",
      sky: "#0ea5e9",
      indigo: "#6366f1",
      violet: "#8b5cf6",
      purple: "#a855f7",
      pink: "#ec4899",
      rose: "#f43f5e",
      red: "#ef4444",
      orange: "#f97316",
      amber: "#f59e0b",
      yellow: "#eab308",
      lime: "#84cc16",
      emerald: "#10b981",
      brown: "#8b5a3c",
      slate: "#64748b",
      ink: "#f2f2f5",
    },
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
    openSafe: [47, 104, 184],
    closeSafe: [179, 88, 6],
    accent: [37, 99, 235],
    accentHex: "#2563eb",
    accentInkHex: "#1b64da",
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
    dongSafe: [
      [179, 88, 6],
      [231, 151, 74],
      [246, 211, 173],
      [200, 206, 207],
      [198, 217, 240],
      [111, 163, 220],
      [47, 104, 184],
    ],
    dongMintRose: [
      [196, 40, 86],
      [232, 122, 152],
      [246, 196, 209],
      [200, 206, 207],
      [188, 234, 216],
      [93, 201, 162],
      [15, 143, 100],
    ],
    dongIndigoAmber: [
      [184, 109, 6],
      [230, 166, 64],
      [247, 219, 168],
      [200, 206, 207],
      [207, 211, 246],
      [131, 140, 230],
      [63, 72, 196],
    ],
    dongEmpty: [110, 125, 133, 26],
    stat: LIGHT_LAND_PRICE,
    statViolet: [
      [241, 237, 249],
      [214, 202, 240],
      [172, 149, 224],
      [127, 96, 204],
      [91, 63, 176],
    ],
    statEmerald: [
      [234, 246, 242],
      [194, 232, 220],
      [127, 209, 184],
      [46, 171, 136],
      [15, 122, 95],
    ],
    statAmber: [
      [253, 243, 228],
      [249, 220, 175],
      [242, 185, 99],
      [220, 130, 24],
      [166, 86, 8],
    ],
    statRose: [
      [252, 236, 241],
      [248, 202, 216],
      [239, 148, 177],
      [219, 77, 123],
      [168, 36, 82],
    ],
    statGray: [
      [238, 240, 242],
      [207, 212, 216],
      [163, 171, 178],
      [111, 120, 128],
      [67, 74, 81],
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
    mark: {
      blue: "#3b82f6",
      sky: "#0ea5e9",
      indigo: "#6366f1",
      violet: "#8b5cf6",
      purple: "#a855f7",
      pink: "#ec4899",
      rose: "#f43f5e",
      red: "#ef4444",
      orange: "#f97316",
      amber: "#f59e0b",
      yellow: "#eab308",
      lime: "#84cc16",
      emerald: "#10b981",
      brown: "#8b5a3c",
      slate: "#64748b",
      ink: "#17171c",
    },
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
  if (layer.id === "highway-name-major") return { "text-opacity": 0.28 };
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
