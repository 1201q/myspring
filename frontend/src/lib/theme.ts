// Map-layer colors per theme, mirrored from src/styles/tokens.css (the design system's tokens.json).
// deck.gl and MapLibre paint properties cannot read CSS variables, so the values live here as well.
export type Theme = "light" | "dark";
export type RGB = [number, number, number];

export type MapPalette = {
  open: RGB;
  close: RGB;
  accent: RGB;
  accentHex: string;
  mapLand: RGB;
  mapLandHex: string;
  inkHex: string;
  inkMutedHex: string;
  selected: RGB;
  onSelected: RGB;
  dongStroke: RGB;
  /** neg-3, neg-2, neg-1, even, pos-1, pos-2, pos-3 */
  dong: [RGB, RGB, RGB, RGB, RGB, RGB, RGB];
  dongEmpty: [number, number, number, number];
  /** stat-1 … stat-5: sequential statistics ramp (population, SGIS). */
  stat: [RGB, RGB, RGB, RGB, RGB];
  /** stat-down-1 … stat-down-3: decreases in change metrics (neutral slate). */
  statDown: [RGB, RGB, RGB];
  /** context-line / context-line-strong: commercial outlines and roads (MapLibre colour strings). */
  contextLine: string;
  contextLineStrong: string;
  /** stop: bus stop marks. */
  stopHex: string;
  mapLabelHex: string;
};

export const MAP_PALETTE: Record<Theme, MapPalette> = {
  dark: {
    open: [65, 207, 182],
    close: [244, 166, 107],
    accent: [138, 180, 255],
    accentHex: "#8ab4ff",
    mapLand: [15, 20, 23],
    mapLandHex: "#0f1417",
    inkHex: "#eef3f1",
    inkMutedHex: "#a3b1ad",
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
    statDown: [
      [42, 50, 56],
      [70, 83, 92],
      [111, 130, 144],
    ],
    contextLine: "rgba(238, 243, 241, 0.55)",
    contextLineStrong: "rgba(238, 243, 241, 0.85)",
    stopHex: "#c9d3cf",
    mapLabelHex: "#8a9894",
  },
  light: {
    open: [19, 161, 137],
    close: [224, 122, 53],
    accent: [47, 107, 219],
    accentHex: "#2f6bdb",
    mapLand: [236, 238, 234],
    mapLandHex: "#eceeea",
    inkHex: "#0f1a17",
    inkMutedHex: "#4f5d58",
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
    statDown: [
      [221, 226, 229],
      [179, 190, 197],
      [127, 143, 153],
    ],
    contextLine: "rgba(15, 26, 23, 0.5)",
    contextLineStrong: "rgba(15, 26, 23, 0.78)",
    stopHex: "#3c4a45",
    mapLabelHex: "#5f6c67",
  },
};

/** Fill opacity (0–255) for statistics fills, as for dong fills; dots are drawn above. */
export const STAT_ALPHA = 184;

/**
 * Colours for a number of ordered classes, spread evenly over the five stat stops (linear RGB
 * interpolation). Each metric keeps its own class count while map and legend stay identical.
 */
export function statClasses(count: number, palette: MapPalette): RGB[] {
  return Array.from({ length: count }, (_, index) => {
    const at = count === 1 ? 4 : (index * 4) / (count - 1);
    const low = Math.floor(at);
    const high = Math.min(4, low + 1);
    const t = at - low;
    const a = palette.stat[low];
    const b = palette.stat[high];
    return [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t)) as RGB;
  });
}

/**
 * Diverging change colour: decreases use stat-down (three steps), no change dong-even, increases
 * stat-2, stat-3, stat-5. strength is |value| / scale.
 */
export function statChange(value: number, strength: number, palette: MapPalette): RGB {
  if (value === 0) return palette.dong[3];
  const step = strength > 0.66 ? 2 : strength > 0.33 ? 1 : 0;
  return value < 0
    ? palette.statDown[step]
    : [palette.stat[1], palette.stat[2], palette.stat[4]][step];
}

export const rgb = ([r, g, b]: RGB) => `rgb(${r}, ${g}, ${b})`;
