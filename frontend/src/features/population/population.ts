import type { DongBoundaries } from "../dong/dongStatistics";
import type { MapPalette } from "../../lib/theme";
import { STAT_ALPHA, statChange } from "../../lib/theme.ts";

export type PopulationRow = {
  population: number;
  households: number | null;
  ages: number[] | null;
  householdSizes: number[] | null;
  ageConflict?: true;
  householdSizeConflict?: true;
  aggregated?: true;
  populationSource?: "age" | "mixed";
};
export type PopulationDataset = {
  version: number;
  regionId: string;
  boundaryVersion: string;
  months: string[];
  rows: Record<string, (PopulationRow | null)[]>;
};
export type PopulationSummaryRow = {
  cur: PopulationRow | null;
  prev: PopulationRow | null;
  pops: (number | null)[];
  extra?: [number, number][];
};
export type PopulationSummaryDataset = {
  version: number;
  regionId: string;
  boundaryVersion: string;
  months: string[];
  sampleIndices: number[];
  rows: Record<string, PopulationSummaryRow>;
};
export type PopulationMetric =
  "population" | "households" | "singleHousehold" | "young" | "senior" | "change";
export const POPULATION_METRICS: Record<PopulationMetric, { label: string; unit: string }> = {
  population: { label: "주민등록 인구", unit: "명" },
  households: { label: "세대 수", unit: "세대" },
  singleHousehold: { label: "1인세대 비중", unit: "%" },
  young: { label: "20~39세 비중", unit: "%" },
  senior: { label: "60세 이상 비중", unit: "%" },
  change: { label: "전월 대비 인구 증감", unit: "명" },
};
export function populationValue(
  row: PopulationRow | null,
  previous: PopulationRow | null,
  metric: PopulationMetric,
): number | null {
  if (!row) return null;
  switch (metric) {
    case "population":
      return row.population;
    case "households":
      return row.households;
    case "singleHousehold":
      return row.households && row.householdSizes
        ? (row.householdSizes[0] / row.households) * 100
        : null;
    case "change":
      return previous &&
        row.populationSource !== "mixed" &&
        row.populationSource === previous.populationSource
        ? row.population - previous.population
        : null;
    case "young":
      return row.population && row.ages
        ? ((row.ages[2] + row.ages[3]) / row.population) * 100
        : null;
    case "senior":
      return row.population && row.ages
        ? (row.ages.slice(6).reduce((a, b) => a + b, 0) / row.population) * 100
        : null;
  }
}
/** Classes for level metrics: equal fifths of the current scale (legend: `populationBreaks`). */
export const POPULATION_CLASSES = 5;
export const populationBreaks = (scale: number) =>
  Array.from({ length: POPULATION_CLASSES + 1 }, (_, i) => (scale * i) / POPULATION_CLASSES);

/**
 * Fill colour: level metrics use the stat ramp in five classes; the change metric is diverging
 * (stat-down for decreases, dong-even for none, stat for increases). Never accent or open/close.
 */
export function populationColor(
  value: number | null,
  scale: number,
  metric: PopulationMetric,
  palette: MapPalette,
): [number, number, number, number] {
  if (value === null) return palette.dongEmpty;
  const strength = Math.min(1, Math.abs(value) / Math.max(1, scale));
  if (metric === "change") return [...statChange(value, strength, palette), STAT_ALPHA];
  const index = Math.min(POPULATION_CLASSES - 1, Math.floor(strength * POPULATION_CLASSES));
  return [...palette.stat[index], STAT_ALPHA];
}
function validPopulationRow(row: PopulationRow | null): boolean {
  return (
    row === null ||
    (Number.isSafeInteger(row.population) &&
      row.population >= 0 &&
      (row.populationSource === undefined ||
        ((row.populationSource === "age" || row.populationSource === "mixed") &&
          row.households === null)) &&
      (row.households === null ||
        (Number.isSafeInteger(row.households) && row.households >= 0)) &&
      (row.ageConflict === undefined || (row.ageConflict === true && row.ages === null)) &&
      (row.householdSizeConflict === undefined ||
        (row.householdSizeConflict === true && row.householdSizes === null)) &&
      (row.aggregated === undefined || row.aggregated === true) &&
      (row.ages === null ||
        (Array.isArray(row.ages) &&
          row.ages.length === 11 &&
          row.ages.every((n) => Number.isSafeInteger(n) && n >= 0) &&
          row.ages.reduce((a, b) => a + b, 0) === row.population)) &&
      (row.householdSizes === null ||
        (row.households !== null &&
          Array.isArray(row.householdSizes) &&
          row.householdSizes.length === 5 &&
          row.householdSizes.every((n) => Number.isSafeInteger(n) && n >= 0) &&
          row.householdSizes.reduce((a, b) => a + b, 0) === row.households)))
  );
}

function validHeader(
  value: {
    version: number;
    regionId: string;
    boundaryVersion: string;
    months: string[];
    rows: unknown;
  },
  regionId: string,
  boundaries: DongBoundaries,
): boolean {
  if (
    value?.version !== 1 ||
    value.regionId !== regionId ||
    value.boundaryVersion !== boundaries.features[0]?.properties.boundaryVersion ||
    !Array.isArray(value.months) ||
    !value.months.length ||
    !value.rows ||
    typeof value.rows !== "object"
  )
    return false;
  return !value.months.some(
    (m, i) => !/^\d{4}-(0[1-9]|1[0-2])$/.test(m) || (i > 0 && m <= value.months[i - 1]),
  );
}

export function validPopulationDataset(
  value: PopulationDataset,
  regionId: string,
  boundaries: DongBoundaries,
): boolean {
  if (!validHeader(value, regionId, boundaries)) return false;
  return boundaries.features.every(({ properties: { code } }) => {
    const rows = value.rows[code];
    return (
      Array.isArray(rows) &&
      rows.length === value.months.length &&
      rows.every(validPopulationRow)
    );
  });
}

export function validPopulationSummary(
  value: PopulationSummaryDataset,
  regionId: string,
  boundaries: DongBoundaries,
): boolean {
  if (!validHeader(value, regionId, boundaries)) return false;
  if (
    !Array.isArray(value.sampleIndices) ||
    value.sampleIndices.some(
      (idx, i) =>
        !Number.isSafeInteger(idx) ||
        idx < 0 ||
        idx >= value.months.length ||
        (i > 0 && idx <= value.sampleIndices[i - 1]),
    )
  )
    return false;
  return boundaries.features.every(({ properties: { code } }) => {
    const entry = value.rows[code];
    if (!entry || typeof entry !== "object") return false;
    if (!validPopulationRow(entry.cur) || !validPopulationRow(entry.prev)) return false;
    if (
      !Array.isArray(entry.pops) ||
      entry.pops.length !== value.sampleIndices.length ||
      entry.pops.some((p) => p !== null && (!Number.isSafeInteger(p) || p < 0))
    )
      return false;
    if (
      entry.extra !== undefined &&
      (!Array.isArray(entry.extra) ||
        entry.extra.some(
          (pair) =>
            !Array.isArray(pair) ||
            pair.length !== 2 ||
            !Number.isSafeInteger(pair[0]) ||
            pair[0] < 0 ||
            pair[0] >= value.months.length ||
            !Number.isSafeInteger(pair[1]) ||
            pair[1] < 0,
        ))
    )
      return false;
    return true;
  });
}

/**
 * Expands a compact summary snapshot (~60-82 KB compressed) into the standard
 * `PopulationDataset` shape so report, SEMAS, and latest-month map layers work
 * identically without downloading the full 13-16 MB 227-month history.
 */
export function expandPopulationSummary(summary: PopulationSummaryDataset): PopulationDataset {
  const nM = summary.months.length;
  const rows: Record<string, (PopulationRow | null)[]> = {};
  for (const [code, entry] of Object.entries(summary.rows)) {
    const arr = new Array<PopulationRow | null>(nM).fill(null);
    for (let i = 0; i < summary.sampleIndices.length; i++) {
      const pop = entry.pops[i];
      if (pop !== null) {
        arr[summary.sampleIndices[i]] = {
          population: pop,
          households: null,
          ages: null,
          householdSizes: null,
        };
      }
    }
    if (entry.extra) {
      for (const [idx, pop] of entry.extra) {
        arr[idx] = {
          population: pop,
          households: null,
          ages: null,
          householdSizes: null,
        };
      }
    }
    if (nM >= 2) arr[nM - 2] = entry.prev;
    if (nM >= 1) arr[nM - 1] = entry.cur;
    rows[code] = arr;
  }
  return {
    version: summary.version,
    regionId: summary.regionId,
    boundaryVersion: summary.boundaryVersion,
    months: summary.months,
    rows,
  };
}
