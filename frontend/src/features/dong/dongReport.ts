import { DISPLAY_CATEGORIES, type DisplayCategorySection } from "../../data/displayCategories.ts";
import { dongDistrict, type DongBoundaries } from "./dongStatistics.ts";
import {
  aggregatePermitMetrics,
  matchingLeafCodes,
  MIN_DENSITY_POPULATION,
  MIN_SURVIVAL_COHORT,
  MIN_TURNOVER_ACTIVE,
  storeDensityPer1000,
  type DongLedgerSummary,
  type PermitMetricsDataset,
  type PermitTuple,
} from "./permitMetrics.ts";
import {
  populationValue,
  type PopulationDataset,
  type PopulationRow,
} from "../population/population.ts";

export type BenchmarkStats = {
  label: string;
  dongCount: number;
  active: number;
  population: number | null;
  densityPer1000: number | null;
  turnoverRate: number | null;
  openRate: number | null;
  closeRate: number | null;
  survival1: number | null;
  survival3: number | null;
  survival5: number | null;
  avgTenureYears: number | null;
  c1: number;
  c3: number;
  c5: number;
};

export type DongReportCategoryRow = {
  id: string;
  name: string;
  section: DisplayCategorySection;
  excludeFromRank: boolean;
  active: number;
  share: number;
  open12m: number;
  close12m: number;
  net12m: number;
  turnoverRate: number | null;
  survival1: number | null;
  survival3: number | null;
  survival5: number | null;
  avgTenureYears: number | null;
  c1: number;
  c3: number;
  c5: number;
};

export type DongReportDemographics = {
  month: string;
  population: number;
  change: number | null;
  households: number | null;
  peoplePerHousehold: number | null;
  singleShare: number | null;
  youngShare: number | null;
  seniorShare: number | null;
  ages: number[] | null;
  householdSizes: number[] | null;
  regionSingleShare: number | null;
  regionYoungShare: number | null;
  regionSeniorShare: number | null;
};

export type DongReportRanks = {
  activeInDistrict: { at: number; of: number } | null;
  activeInRegion: { at: number; of: number } | null;
  survival3InDistrict: { at: number; of: number } | null;
  survival3InRegion: { at: number; of: number } | null;
};

export type DongReportModel = {
  code: string;
  name: string;
  fullName: string;
  districtName: string;
  regionName: string;
  asOf: string;
  scopeId: string;
  scopeLabel: string;
  summary: DongLedgerSummary;
  densityPer1000: number | null;
  population: number | null;
  district: BenchmarkStats;
  region: BenchmarkStats;
  ranks: DongReportRanks;
  categories: DongReportCategoryRow[];
  demographics: DongReportDemographics | null;
};

function poolSummary(
  dongs: Record<string, Record<string, PermitTuple>>,
  codes: string[],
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

  for (const dongCode of codes) {
    const cells = dongs[dongCode];
    if (!cells) continue;
    for (const leaf of leafCodes) {
      const t = cells[String(leaf)];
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

function buildBenchmark(
  label: string,
  dongCodes: string[],
  metrics: PermitMetricsDataset,
  leafCodes: number[],
  popByDong: Map<string, number | null>,
): BenchmarkStats {
  const pooled = poolSummary(metrics.dongs, dongCodes, leafCodes);
  let totalPop = 0;
  let hasPop = false;
  for (const code of dongCodes) {
    const pop = popByDong.get(code);
    if (pop !== null && pop !== undefined && pop > 0) {
      totalPop += pop;
      hasPop = true;
    }
  }
  return {
    label,
    dongCount: dongCodes.length,
    active: pooled.active,
    population: hasPop ? totalPop : null,
    densityPer1000: hasPop && totalPop >= MIN_DENSITY_POPULATION ? (pooled.active / totalPop) * 1000 : null,
    turnoverRate: pooled.active >= MIN_TURNOVER_ACTIVE ? pooled.turnoverRate : null,
    openRate: pooled.active >= MIN_TURNOVER_ACTIVE ? pooled.openRate : null,
    closeRate: pooled.active >= MIN_TURNOVER_ACTIVE ? pooled.closeRate : null,
    survival1: pooled.c1 >= MIN_SURVIVAL_COHORT ? pooled.survival1 : null,
    survival3: pooled.c3 >= MIN_SURVIVAL_COHORT ? pooled.survival3 : null,
    survival5: pooled.c5 >= MIN_SURVIVAL_COHORT ? pooled.survival5 : null,
    avgTenureYears: pooled.avgTenureYears,
    c1: pooled.c1,
    c3: pooled.c3,
    c5: pooled.c5,
  };
}

function rankInScope(
  targetCode: string,
  entries: { code: string; value: number | null; tieBreaker: number }[],
): { at: number; of: number } | null {
  const valid = entries
    .filter((e): e is { code: string; value: number; tieBreaker: number } => e.value !== null)
    .sort((a, b) => b.value - a.value || b.tieBreaker - a.tieBreaker);
  const idx = valid.findIndex((e) => e.code === targetCode);
  return idx >= 0 ? { at: idx + 1, of: valid.length } : null;
}

function buildDemographics(
  targetCode: string,
  allCodes: string[],
  population: PopulationDataset | null,
  asOf: string,
): { demographics: DongReportDemographics | null; popByDong: Map<string, number | null> } {
  const popByDong = new Map<string, number | null>();
  if (!population || !population.months.length) {
    return { demographics: null, popByDong };
  }
  const targetMonth = asOf.slice(0, 7);
  let idx = population.months.indexOf(targetMonth);
  if (idx < 0) idx = population.months.length - 1;
  const monthStr = population.months[idx]!;
  const date = new Date(`${monthStr}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() - 1);
  const prevIdx = population.months.indexOf(date.toISOString().slice(0, 7));

  let regPopForAge = 0;
  let regYoung = 0;
  let regSenior = 0;
  let regHouseholdsForSize = 0;
  let regSingle = 0;

  for (const code of allCodes) {
    const row: PopulationRow | null = population.rows[code]?.[idx] ?? null;
    popByDong.set(code, row?.population ?? null);
    if (!row) continue;
    if (row.ages && row.population > 0) {
      regPopForAge += row.population;
      regYoung += row.ages[2] + row.ages[3];
      regSenior += row.ages.slice(6).reduce((a, b) => a + b, 0);
    }
    if (row.householdSizes && row.households && row.households > 0) {
      regHouseholdsForSize += row.households;
      regSingle += row.householdSizes[0];
    }
  }

  const row = population.rows[targetCode]?.[idx] ?? null;
  if (!row) return { demographics: null, popByDong };
  const prev = prevIdx >= 0 ? (population.rows[targetCode]?.[prevIdx] ?? null) : null;

  return {
    popByDong,
    demographics: {
      month: monthStr.replace("-", "."),
      population: row.population,
      change: populationValue(row, prev, "change"),
      households: row.households,
      peoplePerHousehold: row.households ? row.population / row.households : null,
      singleShare: populationValue(row, prev, "singleHousehold"),
      youngShare: populationValue(row, prev, "young"),
      seniorShare: populationValue(row, prev, "senior"),
      ages: row.ages,
      householdSizes: row.householdSizes,
      regionSingleShare: regHouseholdsForSize > 0 ? (regSingle / regHouseholdsForSize) * 100 : null,
      regionYoungShare: regPopForAge > 0 ? (regYoung / regPopForAge) * 100 : null,
      regionSeniorShare: regPopForAge > 0 ? (regSenior / regPopForAge) * 100 : null,
    },
  };
}

/**
 * Builds a complete administrative dong commercial report from already-loaded regional snapshots.
 * Pure function so it can be memoized and unit-tested directly.
 */
export function buildDongReport({
  dongCode,
  regionName,
  boundaries,
  metrics,
  population,
  categoryId = "",
}: {
  dongCode: string;
  regionName: string;
  boundaries: DongBoundaries;
  metrics: PermitMetricsDataset;
  population: PopulationDataset | null;
  categoryId?: string;
}): DongReportModel | null {
  const feature = boundaries.features.find((f) => f.properties.code === dongCode);
  if (!feature) return null;

  const { name, fullName } = feature.properties;
  const districtName = dongDistrict(fullName) || regionName;
  const allCodes = boundaries.features.map((f) => f.properties.code);
  const districtCodes = boundaries.features
    .filter((f) => dongDistrict(f.properties.fullName) === districtName)
    .map((f) => f.properties.code);
  const effectiveDistrictCodes = districtCodes.length > 0 ? districtCodes : allCodes;

  const scopeGroup = categoryId ? DISPLAY_CATEGORIES.find((c) => c.id === categoryId) : null;
  const scopeId = scopeGroup?.id ?? "";
  const scopeLabel = scopeGroup?.name ?? "전체 업종";
  const scopeLeafCodes = matchingLeafCodes(metrics.leaves, scopeId);

  const { demographics, popByDong } = buildDemographics(
    dongCode,
    allCodes,
    population,
    metrics.sourceAsOf,
  );
  const dongPop = popByDong.get(dongCode) ?? null;

  const summary = aggregatePermitMetrics(metrics.dongs[dongCode], scopeLeafCodes);
  const densityPer1000 = storeDensityPer1000(summary.active, dongPop);

  const district = buildBenchmark(
    districtName,
    effectiveDistrictCodes,
    metrics,
    scopeLeafCodes,
    popByDong,
  );
  const region = buildBenchmark(regionName, allCodes, metrics, scopeLeafCodes, popByDong);

  // Ranks within district and region for the active scope
  const regionSummaries = allCodes.map((code) => {
    const s = aggregatePermitMetrics(metrics.dongs[code], scopeLeafCodes);
    return { code, s };
  });
  const districtCodeSet = new Set(effectiveDistrictCodes);
  const districtSummaries = regionSummaries.filter((x) => districtCodeSet.has(x.code));

  const ranks: DongReportRanks = {
    activeInDistrict: rankInScope(
      dongCode,
      districtSummaries.map(({ code, s }) => ({
        code,
        value: s.active > 0 ? s.active : null,
        tieBreaker: s.open12m,
      })),
    ),
    activeInRegion: rankInScope(
      dongCode,
      regionSummaries.map(({ code, s }) => ({
        code,
        value: s.active > 0 ? s.active : null,
        tieBreaker: s.open12m,
      })),
    ),
    survival3InDistrict: rankInScope(
      dongCode,
      districtSummaries.map(({ code, s }) => ({
        code,
        value: s.c3 >= MIN_SURVIVAL_COHORT ? s.survival3 : null,
        tieBreaker: s.active,
      })),
    ),
    survival3InRegion: rankInScope(
      dongCode,
      regionSummaries.map(({ code, s }) => ({
        code,
        value: s.c3 >= MIN_SURVIVAL_COHORT ? s.survival3 : null,
        tieBreaker: s.active,
      })),
    ),
  };

  // All 25 display categories (23 ranked + 2 other) for this dong
  const allLeafCodes = metrics.leaves.map((l) => l.code);
  const dongTotalActive = aggregatePermitMetrics(metrics.dongs[dongCode], allLeafCodes).active;

  const categories: DongReportCategoryRow[] = DISPLAY_CATEGORIES.map((group) => {
    const leafCodes = matchingLeafCodes(metrics.leaves, group.id);
    const s = aggregatePermitMetrics(metrics.dongs[dongCode], leafCodes);
    return {
      id: group.id,
      name: group.name,
      section: group.section,
      excludeFromRank: !!group.excludeFromRank,
      active: s.active,
      share: dongTotalActive > 0 ? (s.active / dongTotalActive) * 100 : 0,
      open12m: s.open12m,
      close12m: s.close12m,
      net12m: s.open12m - s.close12m,
      turnoverRate: s.active >= MIN_TURNOVER_ACTIVE ? s.turnoverRate : null,
      survival1: s.c1 >= MIN_SURVIVAL_COHORT ? s.survival1 : null,
      survival3: s.c3 >= MIN_SURVIVAL_COHORT ? s.survival3 : null,
      survival5: s.c5 >= MIN_SURVIVAL_COHORT ? s.survival5 : null,
      avgTenureYears: s.avgTenureYears,
      c1: s.c1,
      c3: s.c3,
      c5: s.c5,
    };
  });

  return {
    code: dongCode,
    name,
    fullName,
    districtName,
    regionName,
    asOf: metrics.sourceAsOf,
    scopeId,
    scopeLabel,
    summary,
    densityPer1000,
    population: dongPop,
    district,
    region,
    ranks,
    categories,
    demographics,
  };
}
