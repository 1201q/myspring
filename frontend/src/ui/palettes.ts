// CSS token names and matching MapPalette ramps, in picker order.
const dongSteps = ["neg-3", "neg-2", "neg-1", "even", "pos-1", "pos-2", "pos-3"];
export const DONG_PALETTES = (
  [
    { key: "default", label: "기본 (청록–주황)", ramp: "dong" },
    { key: "safe", label: "색약 안전 (파랑–주황)", ramp: "dongSafe" },
    { key: "mintRose", label: "민트–장미", ramp: "dongMintRose" },
    { key: "indigoAmber", label: "남색–호박", ramp: "dongIndigoAmber" },
  ] as const
).map((option) => {
  const suffix = option.key === "default" ? "" : "-" + option.key.toLowerCase();
  const vars = dongSteps.map((step) => `var(--dong${suffix}-${step})`);
  return {
    ...option,
    vars,
    strip: [vars[0], vars[1], vars[3], vars[5], vars[6]],
    scope: suffix ? "pal" + suffix : "",
  };
});

export const STAT_PALETTES = (
  [
    { key: "blue", label: "파랑", ramp: "stat" },
    { key: "violet", label: "보라", ramp: "statViolet" },
    { key: "emerald", label: "초록", ramp: "statEmerald" },
    { key: "amber", label: "주황", ramp: "statAmber" },
    { key: "rose", label: "장미", ramp: "statRose" },
    { key: "gray", label: "회색", ramp: "statGray" },
  ] as const
).map((option) => {
  const suffix = option.key === "blue" ? "" : "-" + option.key;
  const vars = [1, 2, 3, 4, 5].map((step) => `var(--stat${suffix}-${step})`);
  return { ...option, vars, scope: suffix ? "pal" + suffix : "" };
});

export const BIZ_PALETTES = [
  { key: "default", label: "기본 (청록 · 주황)", openVar: "var(--open)", closeVar: "var(--close)" },
  {
    key: "safe",
    label: "색약 안전 (파랑 · 주황)",
    openVar: "var(--dong-safe-pos-3)",
    closeVar: "var(--dong-safe-neg-3)",
  },
] as const;

export type DongPalette = (typeof DONG_PALETTES)[number]["key"];
export type StatPalette = (typeof STAT_PALETTES)[number]["key"];
export type BizPalette = (typeof BIZ_PALETTES)[number]["key"];

export const dongPalette = (key: DongPalette) =>
  DONG_PALETTES.find((p) => p.key === key) ?? DONG_PALETTES[0];
export const statPalette = (key: StatPalette) =>
  STAT_PALETTES.find((p) => p.key === key) ?? STAT_PALETTES[0];
export const bizPalette = (key: BizPalette) =>
  BIZ_PALETTES.find((p) => p.key === key) ?? BIZ_PALETTES[0];
