import { DISPLAY_CATEGORIES, type DisplayCategorySection } from "../../data/displayCategories.ts";
import { dongInArea, type SigunguBoundaries } from "../../data/sigungu.ts";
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
  regionAgeShares: number[] | null;
  regionHouseholdSizeShares: number[] | null;
  yearlySeries: { year: number; population: number }[];
};

export type DongReportRanks = {
  activeInDistrict: { at: number; of: number } | null;
  activeInRegion: { at: number; of: number } | null;
  survival3InDistrict: { at: number; of: number } | null;
  survival3InRegion: { at: number; of: number } | null;
};

export type DongReportPercentile = {
  me: number | null;
  gu: number | null;
};

export type DongReportRankBar = {
  code: string;
  name: string;
  value: number;
};

export type ReportScopeLevel = "region" | "area" | "dong";

export type ChildRankItem = {
  code: string;
  name: string;
  sub?: string;
  kind: "area" | "dong";
  active: number;
  open12m: number;
  close12m: number;
  net12m: number;
  survival3: number | null;
};

export type DongReportModel = {
  scopeLevel: ReportScopeLevel;
  code: string;
  name: string;
  fullName: string;
  eyebrow: string;
  parentLabel: string | null;
  districtName: string;
  regionName: string;
  districtIsRegion: boolean;
  asOf: string;
  scopeId: string;
  scopeLabel: string;
  summary: DongLedgerSummary;
  densityPer1000: number | null;
  population: number | null;
  district: BenchmarkStats;
  region: BenchmarkStats;
  ranks: DongReportRanks;
  districtActiveBars: DongReportRankBar[];
  rankBarLabel: string;
  rankBarCaption: { scope: string; at: number; of: number } | null;
  percentiles: {
    density: DongReportPercentile;
    turnover: DongReportPercentile;
    tenure: DongReportPercentile;
  } | null;
  percentileScopeLabel: string;
  categories: DongReportCategoryRow[];
  demographics: DongReportDemographics | null;
  childAreas: ChildRankItem[];
  childDongs: ChildRankItem[];
};

export function poolSummary(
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

function buildDemographicsForCodes(
  targetCodes: string[],
  allCodes: string[],
  population: PopulationDataset | null,
  asOf: string,
  includeRegionRef: boolean,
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
  const regAges = new Array<number>(11).fill(0);
  const regSizes = new Array<number>(5).fill(0);

  for (const code of allCodes) {
    const row: PopulationRow | null = population.rows[code]?.[idx] ?? null;
    popByDong.set(code, row?.population ?? null);
    if (!row) continue;
    if (row.ages && row.population > 0) {
      regPopForAge += row.population;
      regYoung += row.ages[2] + row.ages[3];
      regSenior += row.ages.slice(6).reduce((a, b) => a + b, 0);
      for (let i = 0; i < 11; i++) regAges[i] += row.ages[i] ?? 0;
    }
    if (row.householdSizes && row.households && row.households > 0) {
      regHouseholdsForSize += row.households;
      regSingle += row.householdSizes[0];
      for (let i = 0; i < 5; i++) regSizes[i] += row.householdSizes[i] ?? 0;
    }
  }

  // Aggregate targetCodes
  let totalPop = 0;
  let hasAnyRow = false;
  let prevTotalPop = 0;
  let hasAllPrev = true;
  let totalHouseholds = 0;
  let hasHouseholds = false;
  const sumAges = new Array<number>(11).fill(0);
  let agePop = 0;
  const sumSizes = new Array<number>(5).fill(0);
  let sizeHouseholds = 0;

  for (const code of targetCodes) {
    const row = population.rows[code]?.[idx] ?? null;
    if (!row) continue;
    hasAnyRow = true;
    totalPop += row.population;
    const prev = prevIdx >= 0 ? (population.rows[code]?.[prevIdx] ?? null) : null;
    if (prev && row.populationSource !== "mixed" && row.populationSource === prev.populationSource) {
      prevTotalPop += prev.population;
    } else {
      hasAllPrev = false;
    }
    if (row.households !== null) {
      totalHouseholds += row.households;
      hasHouseholds = true;
    }
    if (row.ages && row.population > 0) {
      agePop += row.population;
      for (let i = 0; i < 11; i++) sumAges[i] += row.ages[i] ?? 0;
    }
    if (row.householdSizes && row.households && row.households > 0) {
      sizeHouseholds += row.households;
      for (let i = 0; i < 5; i++) sumSizes[i] += row.householdSizes[i] ?? 0;
    }
  }

  if (!hasAnyRow) return { demographics: null, popByDong };

  // Annual population series (latest available month of each calendar year)
  const byYear = new Map<number, number>();
  for (let i = 0; i < population.months.length; i++) {
    let yearPop = 0;
    for (const code of targetCodes) {
      const r = population.rows[code]?.[i];
      if (r && r.population > 0) yearPop += r.population;
    }
    if (yearPop <= 0) continue;
    const year = Number(population.months[i]!.slice(0, 4));
    byYear.set(year, yearPop);
  }
  const yearlySeries = [...byYear.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([year, pop]) => ({ year, population: pop }));

  const youngShare = agePop > 0 ? ((sumAges[2] + sumAges[3]) / agePop) * 100 : null;
  const seniorShare =
    agePop > 0 ? (sumAges.slice(6).reduce((a, b) => a + b, 0) / agePop) * 100 : null;
  const singleShare = sizeHouseholds > 0 ? (sumSizes[0] / sizeHouseholds) * 100 : null;

  return {
    popByDong,
    demographics: {
      month: monthStr.replace("-", "."),
      population: totalPop,
      change: hasAllPrev && prevIdx >= 0 ? totalPop - prevTotalPop : null,
      households: hasHouseholds ? totalHouseholds : null,
      peoplePerHousehold: hasHouseholds && totalHouseholds > 0 ? totalPop / totalHouseholds : null,
      singleShare,
      youngShare,
      seniorShare,
      ages: agePop > 0 ? sumAges : null,
      householdSizes: sizeHouseholds > 0 ? sumSizes : null,
      regionSingleShare:
        includeRegionRef && regHouseholdsForSize > 0
          ? (regSingle / regHouseholdsForSize) * 100
          : null,
      regionYoungShare:
        includeRegionRef && regPopForAge > 0 ? (regYoung / regPopForAge) * 100 : null,
      regionSeniorShare:
        includeRegionRef && regPopForAge > 0 ? (regSenior / regPopForAge) * 100 : null,
      regionAgeShares:
        includeRegionRef && regPopForAge > 0 ? regAges.map((n) => (n / regPopForAge) * 100) : null,
      regionHouseholdSizeShares:
        includeRegionRef && regHouseholdsForSize > 0
          ? regSizes.map((n) => (n / regHouseholdsForSize) * 100)
          : null,
      yearlySeries,
    },
  };
}

function buildDemographics(
  targetCode: string,
  allCodes: string[],
  population: PopulationDataset | null,
  asOf: string,
): { demographics: DongReportDemographics | null; popByDong: Map<string, number | null> } {
  const result = buildDemographicsForCodes([targetCode], allCodes, population, asOf, true);
  // Keep exact single-dong populationValue semantics
  if (result.demographics && population) {
    const targetMonth = asOf.slice(0, 7);
    let idx = population.months.indexOf(targetMonth);
    if (idx < 0) idx = population.months.length - 1;
    const monthStr = population.months[idx]!;
    const date = new Date(`${monthStr}-01T00:00:00Z`);
    date.setUTCMonth(date.getUTCMonth() - 1);
    const prevIdx = population.months.indexOf(date.toISOString().slice(0, 7));
    const row = population.rows[targetCode]?.[idx] ?? null;
    const prev = prevIdx >= 0 ? (population.rows[targetCode]?.[prevIdx] ?? null) : null;
    if (row) {
      result.demographics.change = populationValue(row, prev, "change");
    }
  }
  return result;
}

function percentileRank(value: number | null, sortedValues: number[]): number | null {
  if (value === null || !Number.isFinite(value) || sortedValues.length === 0) return null;
  if (sortedValues.length === 1) return 50;
  let below = 0;
  let equal = 0;
  for (const v of sortedValues) {
    if (v < value) below++;
    else if (v === value) equal++;
  }
  const rank = (below + Math.max(0, equal - 1) * 0.5) / (sortedValues.length - 1);
  return Math.max(0, Math.min(100, Math.round(rank * 100)));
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
  const districtIsRegion = effectiveDistrictCodes.length === allCodes.length;
  const nameByCode = new Map(boundaries.features.map((f) => [f.properties.code, f.properties.name]));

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

  // District rank bars (all dongs in district sorted descending by active count)
  const districtActiveBars: DongReportRankBar[] = districtSummaries
    .map(({ code, s }) => ({
      code,
      name: nameByCode.get(code) ?? code,
      value: s.active,
    }))
    .sort((a, b) => b.value - a.value);

  // Region-wide percentiles (0..100) for density, turnover, and tenure
  const sortedDensities = regionSummaries
    .map(({ code, s }) => {
      const p = popByDong.get(code) ?? null;
      return s.active > 0 && p !== null && p >= MIN_DENSITY_POPULATION ? (s.active / p) * 1000 : null;
    })
    .filter((v): v is number => v !== null)
    .sort((a, b) => a - b);
  const sortedTurnovers = regionSummaries
    .map(({ s }) => (s.active >= MIN_TURNOVER_ACTIVE ? s.turnoverRate : null))
    .filter((v): v is number => v !== null)
    .sort((a, b) => a - b);
  const sortedTenures = regionSummaries
    .map(({ s }) => (s.active > 0 ? s.avgTenureYears : null))
    .filter((v): v is number => v !== null)
    .sort((a, b) => a - b);

  const meDensityValid =
    summary.active > 0 && dongPop !== null && dongPop >= MIN_DENSITY_POPULATION
      ? densityPer1000
      : null;
  const meTurnoverValid = summary.active >= MIN_TURNOVER_ACTIVE ? summary.turnoverRate : null;
  const percentiles = {
    density: {
      me: percentileRank(meDensityValid, sortedDensities),
      gu: districtIsRegion ? null : percentileRank(district.densityPer1000, sortedDensities),
    },
    turnover: {
      me: percentileRank(meTurnoverValid, sortedTurnovers),
      gu: districtIsRegion ? null : percentileRank(district.turnoverRate, sortedTurnovers),
    },
    tenure: {
      me: percentileRank(summary.avgTenureYears, sortedTenures),
      gu: districtIsRegion ? null : percentileRank(district.avgTenureYears, sortedTenures),
    },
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

  const activeRank = districtIsRegion ? ranks.activeInRegion : ranks.activeInDistrict;
  const rankScope = districtIsRegion ? regionName : districtName;

  return {
    scopeLevel: "dong",
    code: dongCode,
    name,
    fullName,
    eyebrow: `${districtName} · 상권 리포트`,
    parentLabel: districtName,
    districtName,
    regionName,
    districtIsRegion,
    asOf: metrics.sourceAsOf,
    scopeId,
    scopeLabel,
    summary,
    densityPer1000,
    population: dongPop,
    district,
    region,
    ranks,
    districtActiveBars,
    rankBarLabel: rankScope,
    rankBarCaption: activeRank ? { scope: rankScope, at: activeRank.at, of: activeRank.of } : null,
    percentiles,
    percentileScopeLabel: `${regionName} ${allCodes.length.toLocaleString("ko-KR")}개 동 가운데`,
    categories,
    demographics,
    childAreas: [],
    childDongs: [],
  };
}

/**
 * Builds a commercial report for ANY geographic level:
 * - "dong": single administrative dong (delegates to buildDongReport)
 * - "area": municipality / gu (기초자치단체)
 * - "region": province / metropolitan city (광역자치단체)
 */
export function buildScopeReport({
  regionId,
  regionName,
  areaCode,
  dongCode,
  boundaries,
  sigunguData,
  metrics,
  population,
  categoryId = "",
}: {
  regionId: string;
  regionName: string;
  areaCode: string | null;
  dongCode: string | null;
  boundaries: DongBoundaries;
  sigunguData: SigunguBoundaries | null;
  metrics: PermitMetricsDataset;
  population: PopulationDataset | null;
  categoryId?: string;
}): DongReportModel | null {
  if (dongCode) {
    return buildDongReport({
      dongCode,
      regionName,
      boundaries,
      metrics,
      population,
      categoryId,
    });
  }

  const allFeatures = boundaries.features;
  const allCodes = allFeatures.map((f) => f.properties.code);
  const scopeGroup = categoryId ? DISPLAY_CATEGORIES.find((c) => c.id === categoryId) : null;
  const scopeId = scopeGroup?.id ?? "";
  const scopeLabel = scopeGroup?.name ?? "전체 업종";
  const scopeLeafCodes = matchingLeafCodes(metrics.leaves, scopeId);
  const allLeafCodes = metrics.leaves.map((l) => l.code);

  // Leaf-level sigungu list (gu for cities with 일반구, otherwise si/gun/gu)
  const leafAreas = (sigunguData?.features ?? []).filter((f) => {
    if (f.properties.kind === "si") {
      const hasGu = sigunguData!.features.some((c) => c.properties.parent === f.properties.code);
      return !hasGu;
    }
    return true;
  });

  const selectedArea = areaCode
    ? sigunguData?.features.find((f) => f.properties.code === areaCode) ?? null
    : null;

  const isArea = !!selectedArea;
  const targetFeatures = selectedArea
    ? allFeatures.filter((f) => dongInArea(f.properties.code, selectedArea.properties))
    : allFeatures;
  const targetCodes = targetFeatures.map((f) => f.properties.code);
  if (!targetCodes.length) return null;

  const { demographics, popByDong } = buildDemographicsForCodes(
    targetCodes,
    allCodes,
    population,
    metrics.sourceAsOf,
    isArea,
  );
  const targetPop = demographics?.population ?? null;
  const summary = poolSummary(metrics.dongs, targetCodes, scopeLeafCodes);
  const densityPer1000 = storeDensityPer1000(summary.active, targetPop);
  const region = buildBenchmark(regionName, allCodes, metrics, scopeLeafCodes, popByDong);
  const district = isArea
    ? buildBenchmark(
        selectedArea.properties.label,
        targetCodes,
        metrics,
        scopeLeafCodes,
        popByDong,
      )
    : region;

  // Compute per-area stats for peer comparison & child area list
  const areaPeers = leafAreas.map((af) => {
    const codes = allFeatures
      .filter((f) => dongInArea(f.properties.code, af.properties))
      .map((f) => f.properties.code);
    const s = poolSummary(metrics.dongs, codes, scopeLeafCodes);
    let pop = 0;
    for (const c of codes) pop += popByDong.get(c) ?? 0;
    return {
      code: af.properties.code,
      name: af.properties.label,
      s,
      pop,
      density: s.active > 0 && pop >= MIN_DENSITY_POPULATION ? (s.active / pop) * 1000 : null,
    };
  });

  const districtActiveBars: DongReportRankBar[] = areaPeers
    .map((p) => ({ code: p.code, name: p.name, value: p.s.active }))
    .sort((a, b) => b.value - a.value);

  const areaRankActive = selectedArea
    ? rankInScope(
        selectedArea.properties.code,
        areaPeers.map((p) => ({
          code: p.code,
          value: p.s.active > 0 ? p.s.active : null,
          tieBreaker: p.s.open12m,
        })),
      )
    : null;

  let percentiles: DongReportModel["percentiles"] = null;
  if (isArea && areaPeers.length > 1) {
    const sortedDensities = areaPeers
      .map((p) => p.density)
      .filter((v): v is number => v !== null)
      .sort((a, b) => a - b);
    const sortedTurnovers = areaPeers
      .map((p) => (p.s.active >= MIN_TURNOVER_ACTIVE ? p.s.turnoverRate : null))
      .filter((v): v is number => v !== null)
      .sort((a, b) => a - b);
    const sortedTenures = areaPeers
      .map((p) => (p.s.active > 0 ? p.s.avgTenureYears : null))
      .filter((v): v is number => v !== null)
      .sort((a, b) => a - b);

    const meDensity =
      summary.active > 0 && targetPop !== null && targetPop >= MIN_DENSITY_POPULATION
        ? densityPer1000
        : null;
    const meTurnover = summary.active >= MIN_TURNOVER_ACTIVE ? summary.turnoverRate : null;
    percentiles = {
      density: { me: percentileRank(meDensity, sortedDensities), gu: null },
      turnover: { me: percentileRank(meTurnover, sortedTurnovers), gu: null },
      tenure: { me: percentileRank(summary.avgTenureYears, sortedTenures), gu: null },
    };
  }

  const totalAllActive = poolSummary(metrics.dongs, targetCodes, allLeafCodes).active;
  const categories: DongReportCategoryRow[] = DISPLAY_CATEGORIES.map((group) => {
    const leafCodes = matchingLeafCodes(metrics.leaves, group.id);
    const s = poolSummary(metrics.dongs, targetCodes, leafCodes);
    return {
      id: group.id,
      name: group.name,
      section: group.section,
      excludeFromRank: !!group.excludeFromRank,
      active: s.active,
      share: totalAllActive > 0 ? (s.active / totalAllActive) * 100 : 0,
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

  const parentCity =
    isArea && selectedArea.properties.kind === "gu" && selectedArea.properties.parent
      ? (sigunguData?.features.find(
          (f) => f.properties.code === selectedArea.properties.parent,
        )?.properties ?? null)
      : null;

  const childAreas: ChildRankItem[] = !isArea
    ? areaPeers
        .map((p) => ({
          code: p.code,
          name: p.name,
          kind: "area" as const,
          active: p.s.active,
          open12m: p.s.open12m,
          close12m: p.s.close12m,
          net12m: p.s.open12m - p.s.close12m,
          survival3: p.s.c3 >= MIN_SURVIVAL_COHORT ? p.s.survival3 : null,
        }))
        .sort((a, b) => b.active - a.active)
    : selectedArea.properties.kind === "si" && sigunguData
      ? sigunguData.features
          .filter(
            (f) =>
              f.properties.kind === "gu" && f.properties.parent === selectedArea.properties.code,
          )
          .map((gu) => {
            const guCodes = boundaries.features
              .filter((b) => dongInArea(b.properties.code, gu.properties))
              .map((b) => b.properties.code);
            const s = poolSummary(metrics.dongs, guCodes, scopeLeafCodes);
            return {
              code: gu.properties.code,
              name: gu.properties.name,
              kind: "area" as const,
              active: s.active,
              open12m: s.open12m,
              close12m: s.close12m,
              net12m: s.open12m - s.close12m,
              survival3: s.c3 >= MIN_SURVIVAL_COHORT ? s.survival3 : null,
            };
          })
          .sort((a, b) => b.active - a.active)
      : [];

  const childDongs: ChildRankItem[] = targetFeatures
    .map((f) => {
      const s = aggregatePermitMetrics(metrics.dongs[f.properties.code], scopeLeafCodes);
      return {
        code: f.properties.code,
        name: f.properties.name,
        sub: isArea ? undefined : dongDistrict(f.properties.fullName),
        kind: "dong" as const,
        active: s.active,
        open12m: s.open12m,
        close12m: s.close12m,
        net12m: s.open12m - s.close12m,
        survival3: s.c3 >= MIN_SURVIVAL_COHORT ? s.survival3 : null,
      };
    })
    .sort((a, b) => b.active - a.active);

  return {
    scopeLevel: isArea ? "area" : "region",
    code: isArea ? selectedArea.properties.code : regionId,
    name: isArea ? selectedArea.properties.label : regionName,
    fullName: isArea ? `${regionName} ${selectedArea.properties.label}` : regionName,
    eyebrow: isArea ? `${regionName} · 지역 상세 리포트` : "지역 리포트",
    parentLabel: isArea ? (parentCity?.name ?? regionName) : null,
    districtName: isArea ? selectedArea.properties.label : regionName,
    regionName,
    districtIsRegion: true,
    asOf: metrics.sourceAsOf,
    scopeId,
    scopeLabel,
    summary,
    densityPer1000,
    population: targetPop,
    district,
    region,
    ranks: {
      activeInDistrict: areaRankActive,
      activeInRegion: areaRankActive,
      survival3InDistrict: null,
      survival3InRegion: null,
    },
    districtActiveBars,
    rankBarLabel: regionName,
    rankBarCaption: areaRankActive
      ? { scope: regionName, at: areaRankActive.at, of: areaRankActive.of }
      : null,
    percentiles,
    percentileScopeLabel: `${regionName} ${areaPeers.length}개 시군구 가운데`,
    categories,
    demographics,
    childAreas,
    childDongs,
  };
}
