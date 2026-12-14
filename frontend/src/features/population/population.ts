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
export function validPopulationDataset(
  value: PopulationDataset,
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
  if (
    value.months.some(
      (m, i) => !/^\d{4}-(0[1-9]|1[0-2])$/.test(m) || (i > 0 && m <= value.months[i - 1]),
    )
  )
    return false;
  return boundaries.features.every(({ properties: { code } }) => {
    const rows = value.rows[code];
    return (
      Array.isArray(rows) &&
      rows.length === value.months.length &&
      rows.every(
        (row) =>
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
                row.householdSizes.reduce((a, b) => a + b, 0) === row.households))),
      )
    );
  });
}
