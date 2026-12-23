import { displayCategoryById } from "../data/displayCategories.ts";
import { FILL_KEYS, type FillKey } from "../ui/layers.ts";
import type { DongMetric } from "../features/dong/permitMetrics.ts";

const VALID_REGIONS = new Set([
  "seoul",
  "busan",
  "daegu",
  "incheon",
  "jeonnamgwangju",
  "daejeon",
  "ulsan",
  "sejong",
  "gyeonggi",
  "gangwon",
  "chungbuk",
  "chungnam",
  "jeonbuk",
  "gyeongbuk",
  "gyeongnam",
  "jeju",
]);

const VALID_METRICS = new Set<DongMetric>([
  "net",
  "active",
  "density",
  "turnover",
  "survival1",
  "survival3",
  "survival5",
]);

const VALID_UNITS = new Set([0, 1, 3, 6, 12]);
const VALID_FILLS = new Set<string>(FILL_KEYS);

export type InitialUrlState = {
  regionId: string;
  areaCode: string | null;
  category: string;
  monthIndex: number | null;
  unit: number;
  dongMetric: DongMetric;
  fillLayer: FillKey | null;
  includeTemporary: boolean;
  reportDongCode: string | null;
};

export type SerializableUrlState = {
  regionId: string;
  areaCode: string | null;
  category: string;
  monthIndex: number | null;
  unit: number;
  dongMetric: DongMetric;
  fillLayer: FillKey | null;
  includeTemporary: boolean;
  reportDongCode: string | null;
};

/** Converts "YYYY-MM" to 1990-01-based month index, or null if invalid. */
export function parseMonthParam(value: string | null): number | null {
  if (!value || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return null;
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  if (year < 1990 || year > 2100) return null;
  return (year - 1990) * 12 + (month - 1);
}

/** Converts 1990-01-based month index to "YYYY-MM". */
export function formatMonthParam(monthIndex: number): string {
  const year = 1990 + Math.floor(monthIndex / 12);
  const month = (monthIndex % 12) + 1;
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function parseUrlState(search: string): InitialUrlState {
  const params = new URLSearchParams(search);

  const rawRegion = params.get("region") ?? "";
  const regionId = VALID_REGIONS.has(rawRegion) ? rawRegion : "seoul";

  const rawArea = params.get("area")?.trim() ?? "";
  const areaCode = /^\d{4,5}$/.test(rawArea) ? rawArea : null;

  const rawCat = params.get("cat")?.trim() ?? "";
  const category = rawCat && displayCategoryById(rawCat) ? rawCat : "";

  const monthIndex = parseMonthParam(params.get("m"));

  const rawUnit = params.get("unit");
  const parsedUnit = rawUnit !== null && /^\d+$/.test(rawUnit) ? Number(rawUnit) : 1;
  const unit = VALID_UNITS.has(parsedUnit) ? parsedUnit : 1;

  const rawMetric = params.get("metric") ?? "";
  const dongMetric: DongMetric = VALID_METRICS.has(rawMetric as DongMetric)
    ? (rawMetric as DongMetric)
    : "net";

  const rawReport = params.get("report")?.trim() ?? "";
  const reportDongCode = /^\d{7,10}$/.test(rawReport) ? rawReport : null;

  const rawFill = params.get("fill") ?? "";
  let fillLayer: FillKey | null = VALID_FILLS.has(rawFill) ? (rawFill as FillKey) : null;
  if (!fillLayer && (reportDongCode || dongMetric !== "net")) {
    fillLayer = "dong";
  }

  const includeTemporary = params.get("temp") === "1";

  return {
    regionId,
    areaCode,
    category,
    monthIndex,
    unit,
    dongMetric,
    fillLayer,
    includeTemporary,
    reportDongCode,
  };
}

export function buildUrlSearch(state: SerializableUrlState): string {
  const params = new URLSearchParams();
  if (state.regionId && state.regionId !== "seoul") params.set("region", state.regionId);
  if (state.areaCode) params.set("area", state.areaCode);
  if (state.category) params.set("cat", state.category);
  if (state.monthIndex !== null && Number.isInteger(state.monthIndex) && state.monthIndex >= 0) {
    params.set("m", formatMonthParam(state.monthIndex));
  }
  if (state.unit !== 1 && VALID_UNITS.has(state.unit)) params.set("unit", String(state.unit));
  if (state.fillLayer) params.set("fill", state.fillLayer);
  if (state.dongMetric !== "net") params.set("metric", state.dongMetric);
  if (state.includeTemporary) params.set("temp", "1");
  if (state.reportDongCode) params.set("report", state.reportDongCode);
  const query = params.toString();
  return query ? `?${query}` : "";
}
