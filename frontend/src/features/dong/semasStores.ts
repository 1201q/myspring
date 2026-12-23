import { dongInArea, type SigunguBoundaries } from "../../data/sigungu.ts";
import { dongDistrict, type DongBoundaries } from "./dongStatistics.ts";
import { MIN_DENSITY_POPULATION } from "./permitMetrics.ts";
import type { PopulationDataset } from "../population/population.ts";

export type SemasMajor = {
  code: number;
  id: string;
  name: string;
};

export type SemasDongEntry = {
  /** Total active stores in this dong. */
  t: number;
  /** Counts per 10 official SEMAS major categories (I2, G2, M1, S2, P1, N1, L1, R1, Q1, I1). */
  m: number[];
  /** Retail (G2) breakdown: [의류·신발(G209), 종합·식료품(G204+G205), 화장품·가전·잡화 등]. */
  r: [number, number, number];
};

export type SemasStoresDataset = {
  version: number;
  regionId: string;
  boundaryVersion: string;
  asOfMonth: string;
  majors: SemasMajor[];
  retailSubs: string[];
  dongs: Record<string, SemasDongEntry>;
  unassigned: SemasDongEntry;
  audit: {
    scannedRows: number;
    assignedRows: number;
    unassignedRows: number;
    invalidCoordRows: number;
  };
};

export type SemasCategoryShare = {
  id: string;
  name: string;
  count: number;
  share: number;
};

export type DongSemasSummary = {
  asOfMonth: string;
  total: number;
  densityPer1000: number | null;
  districtLabel: string;
  districtIsRegion: boolean;
  districtDensityPer1000: number | null;
  regionLabel: string;
  regionDensityPer1000: number | null;
  rankInDistrict: { at: number; of: number } | null;
  rankInRegion: { at: number; of: number } | null;
  districtBars: { code: string; name: string; value: number }[];
  majors: SemasCategoryShare[];
  nonPermit: SemasCategoryShare[];
};

export function validSemasStoresDataset(
  value: SemasStoresDataset,
  regionId: string,
  boundaries?: DongBoundaries | null,
): boolean {
  if (
    value?.version !== 1 ||
    value.regionId !== regionId ||
    !value.asOfMonth ||
    !Array.isArray(value.majors) ||
    value.majors.length !== 10 ||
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
  if (boundaries) {
    return boundaries.features.every(({ properties: { code } }) => code in value.dongs);
  }
  return true;
}

export function buildDongSemasSummary({
  dongCode,
  regionName,
  boundaries,
  semas,
  population,
}: {
  dongCode: string;
  regionName: string;
  boundaries: DongBoundaries;
  semas: SemasStoresDataset;
  population: PopulationDataset | null;
}): DongSemasSummary | null {
  const feature = boundaries.features.find((f) => f.properties.code === dongCode);
  const entry = semas.dongs[dongCode];
  if (!feature || !entry) return null;

  const districtName = dongDistrict(feature.properties.fullName) || regionName;
  const allCodes = boundaries.features.map((f) => f.properties.code);
  const districtCodes = boundaries.features
    .filter((f) => dongDistrict(f.properties.fullName) === districtName)
    .map((f) => f.properties.code);
  const effectiveDistrictCodes = districtCodes.length > 0 ? districtCodes : allCodes;
  const districtIsRegion = effectiveDistrictCodes.length === allCodes.length;
  const nameByCode = new Map(boundaries.features.map((f) => [f.properties.code, f.properties.name]));
  const districtBars = effectiveDistrictCodes
    .map((code) => ({
      code,
      name: nameByCode.get(code) ?? code,
      value: semas.dongs[code]?.t ?? 0,
    }))
    .sort((a, b) => b.value - a.value);

  // Match population month to SEMAS snapshot month (fallback to latest)
  const popByDong = new Map<string, number | null>();
  if (population && population.months.length) {
    let idx = population.months.indexOf(semas.asOfMonth);
    if (idx < 0) idx = population.months.length - 1;
    for (const code of allCodes) {
      popByDong.set(code, population.rows[code]?.[idx]?.population ?? null);
    }
  }

  const dongPop = popByDong.get(dongCode) ?? null;
  const densityPer1000 =
    dongPop !== null && dongPop >= MIN_DENSITY_POPULATION ? (entry.t / dongPop) * 1000 : null;

  const pooledDensity = (codes: string[]) => {
    let stores = 0;
    let pop = 0;
    for (const c of codes) {
      const p = popByDong.get(c);
      if (p !== null && p !== undefined && p > 0) {
        stores += semas.dongs[c]?.t ?? 0;
        pop += p;
      }
    }
    return pop >= MIN_DENSITY_POPULATION ? (stores / pop) * 1000 : null;
  };

  const rankOf = (codes: string[]) => {
    const sorted = codes
      .map((code) => ({ code, t: semas.dongs[code]?.t ?? 0 }))
      .filter((x) => x.t > 0)
      .sort((a, b) => b.t - a.t);
    const idx = sorted.findIndex((x) => x.code === dongCode);
    return idx >= 0 ? { at: idx + 1, of: sorted.length } : null;
  };

  const total = entry.t;
  const shareOf = (count: number) => (total > 0 ? (count / total) * 100 : 0);

  const majors: SemasCategoryShare[] = semas.majors
    .map((m, i) => ({
      id: m.id,
      name: m.name,
      count: entry.m[i] ?? 0,
      share: shareOf(entry.m[i] ?? 0),
    }))
    .sort((a, b) => b.count - a.count);

  const majorIdx = (id: string) => semas.majors.findIndex((m) => m.id === id);
  const eduCount = entry.m[majorIdx("P1")] ?? 0;
  const realEstateCount = entry.m[majorIdx("L1")] ?? 0;
  const profCount = entry.m[majorIdx("M1")] ?? 0;

  const nonPermit: SemasCategoryShare[] = [
    { id: "apparel", name: "의류·신발", count: entry.r[0] ?? 0, share: shareOf(entry.r[0] ?? 0) },
    { id: "grocery", name: "종합·식료품", count: entry.r[1] ?? 0, share: shareOf(entry.r[1] ?? 0) },
    {
      id: "other_retail",
      name: "화장품·잡화 등",
      count: entry.r[2] ?? 0,
      share: shareOf(entry.r[2] ?? 0),
    },
    { id: "education", name: "학원·교육", count: eduCount, share: shareOf(eduCount) },
    { id: "realestate", name: "부동산", count: realEstateCount, share: shareOf(realEstateCount) },
    { id: "professional", name: "전문·기술", count: profCount, share: shareOf(profCount) },
  ];

  return {
    asOfMonth: semas.asOfMonth.replace("-", "."),
    total,
    densityPer1000,
    districtLabel: districtName,
    districtIsRegion,
    districtDensityPer1000: pooledDensity(effectiveDistrictCodes),
    regionLabel: regionName,
    regionDensityPer1000: pooledDensity(allCodes),
    rankInDistrict: rankOf(effectiveDistrictCodes),
    rankInRegion: rankOf(allCodes),
    districtBars,
    majors,
    nonPermit,
  };
}

/** Multi-level SEMAS store summary for region (광역), area (기초), or dong (행정동). */
export function buildScopeSemasSummary({
  regionName,
  areaCode,
  dongCode,
  boundaries,
  sigunguData,
  semas,
  population,
}: {
  regionName: string;
  areaCode: string | null;
  dongCode: string | null;
  boundaries: DongBoundaries;
  sigunguData: SigunguBoundaries | null;
  semas: SemasStoresDataset;
  population: PopulationDataset | null;
}): DongSemasSummary | null {
  if (dongCode) {
    return buildDongSemasSummary({ dongCode, regionName, boundaries, semas, population });
  }

  const allFeatures = boundaries.features;
  const allCodes = allFeatures.map((f) => f.properties.code);
  const selectedArea = areaCode
    ? sigunguData?.features.find((f) => f.properties.code === areaCode) ?? null
    : null;
  const targetCodes = selectedArea
    ? allFeatures
        .filter((f) => dongInArea(f.properties.code, selectedArea.properties))
        .map((f) => f.properties.code)
    : allCodes;
  if (!targetCodes.length) return null;

  let total = 0;
  const mSum = new Array<number>(10).fill(0);
  const rSum: [number, number, number] = [0, 0, 0];
  for (const code of targetCodes) {
    const e = semas.dongs[code];
    if (!e) continue;
    total += e.t;
    for (let i = 0; i < 10; i++) mSum[i] += e.m[i] ?? 0;
    rSum[0] += e.r[0] ?? 0;
    rSum[1] += e.r[1] ?? 0;
    rSum[2] += e.r[2] ?? 0;
  }

  const popByDong = new Map<string, number | null>();
  if (population && population.months.length) {
    let idx = population.months.indexOf(semas.asOfMonth);
    if (idx < 0) idx = population.months.length - 1;
    for (const code of allCodes) {
      popByDong.set(code, population.rows[code]?.[idx]?.population ?? null);
    }
  }
  const pooledDensity = (codes: string[]) => {
    let stores = 0;
    let pop = 0;
    for (const c of codes) {
      const p = popByDong.get(c);
      if (p !== null && p !== undefined && p > 0) {
        stores += semas.dongs[c]?.t ?? 0;
        pop += p;
      }
    }
    return pop >= MIN_DENSITY_POPULATION ? (stores / pop) * 1000 : null;
  };

  const leafAreas = (sigunguData?.features ?? []).filter((f) => {
    if (f.properties.kind === "si") {
      return !sigunguData!.features.some((c) => c.properties.parent === f.properties.code);
    }
    return true;
  });
  const districtBars = leafAreas
    .map((af) => {
      let sum = 0;
      for (const f of allFeatures) {
        if (dongInArea(f.properties.code, af.properties)) {
          sum += semas.dongs[f.properties.code]?.t ?? 0;
        }
      }
      return { code: af.properties.code, name: af.properties.label, value: sum };
    })
    .sort((a, b) => b.value - a.value);

  const areaRankIdx = selectedArea
    ? districtBars.findIndex((b) => b.code === selectedArea.properties.code)
    : -1;
  const rankInRegion =
    areaRankIdx >= 0 ? { at: areaRankIdx + 1, of: districtBars.length } : null;

  const shareOf = (count: number) => (total > 0 ? (count / total) * 100 : 0);
  const majors: SemasCategoryShare[] = semas.majors
    .map((m, i) => ({ id: m.id, name: m.name, count: mSum[i]!, share: shareOf(mSum[i]!) }))
    .sort((a, b) => b.count - a.count);

  const majorIdx = (id: string) => semas.majors.findIndex((m) => m.id === id);
  const eduCount = mSum[majorIdx("P1")] ?? 0;
  const realEstateCount = mSum[majorIdx("L1")] ?? 0;
  const profCount = mSum[majorIdx("M1")] ?? 0;

  return {
    asOfMonth: semas.asOfMonth.replace("-", "."),
    total,
    densityPer1000: pooledDensity(targetCodes),
    districtLabel: selectedArea ? selectedArea.properties.label : regionName,
    districtIsRegion: true,
    districtDensityPer1000: pooledDensity(targetCodes),
    regionLabel: regionName,
    regionDensityPer1000: pooledDensity(allCodes),
    rankInDistrict: rankInRegion,
    rankInRegion,
    districtBars,
    majors,
    nonPermit: [
      { id: "apparel", name: "의류·신발", count: rSum[0], share: shareOf(rSum[0]) },
      { id: "grocery", name: "종합·식료품", count: rSum[1], share: shareOf(rSum[1]) },
      { id: "other_retail", name: "화장품·잡화 등", count: rSum[2], share: shareOf(rSum[2]) },
      { id: "education", name: "학원·교육", count: eduCount, share: shareOf(eduCount) },
      { id: "realestate", name: "부동산", count: realEstateCount, share: shareOf(realEstateCount) },
      { id: "professional", name: "전문·기술", count: profCount, share: shareOf(profCount) },
    ],
  };
}
