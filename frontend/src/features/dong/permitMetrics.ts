import type { DongBoundaries } from "./dongStatistics";
import type { MapPalette } from "../../lib/theme";
import { STAT_ALPHA } from "../../lib/theme.ts";
import { displayCategoryById } from "../../data/displayCategories.ts";

export type PermitLeaf = {
  code: number;
  id: string;
  name: string;
  categoryId: string;
  parentId?: string;
};

/**
 * Compact 12-integer tuple per (dong, leaf):
 * [active, open12m, close12m, c1, s1, c3, s3, c5, s5, tenureSumMonths, tenureCount, temp12m]
 */
export type PermitTuple = [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number?,
];

export type PermitMetricsDataset = {
  version: number;
  rulesVersion?: string;
  regionId: string;
  boundaryVersion: string;
  sourceAsOf: string;
  windowMonths: number;
  cohortWindowYears: number;
  fields: string[];
  leaves: PermitLeaf[];
  dongs: Record<string, Record<string, PermitTuple>>;
  unassigned: Record<string, PermitTuple>;
  audit: {
    scannedRows: number;
    assignedRows: number;
    unassignedRows: number;
    closedDateUnknownRows: number;
    pre1990ActiveRows: number;
    sameDayCancelRows?: number;
    temporaryRows?: number;
    brandReclassifiedRows?: number;
  };
};

export type DongMetric =
  | "net"
  | "active"
  | "density"
  | "turnover"
  | "survival1"
  | "survival3"
  | "survival5";

export const DONG_METRICS: Record<
  DongMetric,
  { label: string; shortLabel: string; unit: string; linked: boolean }
> = {
  net: { label: "개폐업 순증", shortLabel: "개폐업 순증", unit: "건", linked: true },
  active: { label: "영업 점포 수", shortLabel: "영업 점포 수", unit: "개", linked: false },
  density: {
    label: "인구 1,000명당 점포",
    shortLabel: "인구 천명당 점포",
    unit: "개",
    linked: false,
  },
  turnover: { label: "연간 회전율", shortLabel: "연간 회전율", unit: "%", linked: false },
  survival1: { label: "1년 생존율", shortLabel: "1년 생존율", unit: "%", linked: false },
  survival3: { label: "3년 생존율", shortLabel: "3년 생존율", unit: "%", linked: false },
  survival5: { label: "5년 생존율", shortLabel: "5년 생존율", unit: "%", linked: false },
};

export const MIN_TURNOVER_ACTIVE = 10;
export const MIN_SURVIVAL_COHORT = 10;
export const MIN_DENSITY_POPULATION = 500;
export const DONG_STAT_CLASSES = 5;

export type DongLedgerSummary = {
  active: number;
  open12m: number;
  close12m: number;
  c1: number;
  s1: number;
  c3: number;
  s3: number;
  c5: number;
  s5: number;
  tenureSumMonths: number;
  tenureCount: number;
  temp12m: number;
  turnoverRate: number | null;
  openRate: number | null;
  closeRate: number | null;
  survival1: number | null;
  survival3: number | null;
  survival5: number | null;
  avgTenureYears: number | null;
};

export function matchingLeafCodes(
  leaves: PermitLeaf[],
  categoryOrGroup: string,
  subCategory = "",
): number[] {
  if (subCategory) {
    const match = leaves.find((l) => l.id === subCategory);
    return match ? [match.code] : [];
  }
  if (categoryOrGroup) {
    const group = displayCategoryById(categoryOrGroup);
    if (group) {
      const leafSet = new Set(group.leafIds);
      return leaves.filter((l) => leafSet.has(l.id)).map((l) => l.code);
    }
    return leaves
      .filter((l) => l.categoryId === categoryOrGroup || l.id === categoryOrGroup)
      .map((l) => l.code);
  }
  return leaves.map((l) => l.code);
}

export function aggregatePermitMetrics(
  dongCells: Record<string, PermitTuple> | undefined,
  leafCodes: number[],
): DongLedgerSummary {
  let active = 0,
    open12m = 0,
    close12m = 0,
    c1 = 0,
    s1 = 0,
    c3 = 0,
    s3 = 0,
    c5 = 0,
    s5 = 0,
    tenureSumMonths = 0,
    tenureCount = 0,
    temp12m = 0;

  if (dongCells) {
    for (const code of leafCodes) {
      const t = dongCells[String(code)];
      if (!t) continue;
      active += t[0];
      open12m += t[1];
      close12m += t[2];
      c1 += t[3];
      s1 += t[4];
      c3 += t[5];
      s3 += t[6];
      c5 += t[7];
      s5 += t[8];
      tenureSumMonths += t[9];
      tenureCount += t[10];
      temp12m += t[11] ?? 0;
    }
  }

  return {
    active,
    open12m,
    close12m,
    c1,
    s1,
    c3,
    s3,
    c5,
    s5,
    tenureSumMonths,
    tenureCount,
    temp12m,
    turnoverRate: active > 0 ? ((open12m + close12m) / active) * 100 : null,
    openRate: active > 0 ? (open12m / active) * 100 : null,
    closeRate: active > 0 ? (close12m / active) * 100 : null,
    survival1: c1 > 0 ? (s1 / c1) * 100 : null,
    survival3: c3 > 0 ? (s3 / c3) * 100 : null,
    survival5: c5 > 0 ? (s5 / c5) * 100 : null,
    avgTenureYears: tenureCount > 0 ? tenureSumMonths / tenureCount / 12 : null,
  };
}

export function storeDensityPer1000(active: number, population: number | null): number | null {
  if (population === null || population <= 0) return null;
  return (active / population) * 1000;
}

/**
 * Value used for choropleth painting & ranking. Returns null when below minimum sample thresholds
 * so small-denominator outliers do not dominate the map or top list.
 */
export function dongLedgerMapValue(
  metric: Exclude<DongMetric, "net">,
  summary: DongLedgerSummary | null,
  population: number | null,
): number | null {
  if (!summary) return null;
  switch (metric) {
    case "active":
      return summary.active > 0 ? summary.active : null;
    case "density":
      if (summary.active <= 0 || population === null || population < MIN_DENSITY_POPULATION)
        return null;
      return (summary.active / population) * 1000;
    case "turnover":
      return summary.active >= MIN_TURNOVER_ACTIVE ? summary.turnoverRate : null;
    case "survival1":
      return summary.c1 >= MIN_SURVIVAL_COHORT ? summary.survival1 : null;
    case "survival3":
      return summary.c3 >= MIN_SURVIVAL_COHORT ? summary.survival3 : null;
    case "survival5":
      return summary.c5 >= MIN_SURVIVAL_COHORT ? summary.survival5 : null;
  }
}

export function dongLedgerScale(
  metric: Exclude<DongMetric, "net">,
  values: (number | null)[],
): number {
  if (metric === "survival1" || metric === "survival3" || metric === "survival5") return 100;
  const finite = values
    .filter((v): v is number => v !== null && Number.isFinite(v) && v > 0)
    .sort((a, b) => a - b);
  if (!finite.length) return 1;
  // Cap at the 95th percentile so extreme business districts do not compress every other dong into class 0.
  const p95 = finite[Math.min(finite.length - 1, Math.floor((finite.length - 1) * 0.95))];
  return Math.max(1, p95);
}

export function dongLedgerBreaks(scale: number): number[] {
  return Array.from({ length: DONG_STAT_CLASSES + 1 }, (_, i) => (scale * i) / DONG_STAT_CLASSES);
}

export function dongLedgerClass(value: number | null, scale: number): number {
  if (value === null || !Number.isFinite(value)) return -1;
  const strength = Math.min(1, Math.max(0, value) / Math.max(1, scale));
  return Math.min(DONG_STAT_CLASSES - 1, Math.floor(strength * DONG_STAT_CLASSES));
}

export function dongLedgerColor(
  value: number | null,
  scale: number,
  palette: MapPalette,
): [number, number, number, number] {
  const index = dongLedgerClass(value, scale);
  if (index < 0) return palette.dongEmpty;
  return [...palette.stat[index], STAT_ALPHA];
}

export function formatLedgerMetric(metric: Exclude<DongMetric, "net">, value: number): string {
  switch (metric) {
    case "active":
      return `${Math.round(value).toLocaleString("ko-KR")}개`;
    case "density":
      return `${value.toFixed(1)}개`;
    case "turnover":
    case "survival1":
    case "survival3":
    case "survival5":
      return `${value.toFixed(1)}%`;
  }
}

export function validPermitMetricsDataset(
  value: PermitMetricsDataset,
  regionId: string,
  boundaries?: DongBoundaries | null,
): boolean {
  if (
    value?.version !== 1 ||
    value.regionId !== regionId ||
    !value.sourceAsOf ||
    !Array.isArray(value.leaves) ||
    !value.leaves.length ||
    !value.dongs ||
    typeof value.dongs !== "object"
  ) {
    return false;
  }
  if (
    boundaries &&
    value.boundaryVersion !== boundaries.features[0]?.properties.boundaryVersion
  ) {
    return false;
  }
  const leafOk = value.leaves.every(
    (l, i) => l && l.code === i && typeof l.id === "string" && typeof l.categoryId === "string",
  );
  if (!leafOk) return false;
  if (boundaries) {
    return boundaries.features.every(({ properties: { code } }) => code in value.dongs);
  }
  return true;
}
