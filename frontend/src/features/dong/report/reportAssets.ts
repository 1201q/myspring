import type { NationalTotals, ScopeInput } from "./benchmarks.ts";

type Tenure = { bins: number[]; median: number | null };
export type History = {
  active: number;
  stock: number[];
  cohort: number[];
  operating: Tenure;
  closed: Tenure;
};
export type RegionalAsset = {
  scopeCode: string;
  scopeLevel: string;
  regionId: string;
  months: string[];
  summaries: Record<string, History>;
  transport: { months: string[]; daily: number[]; complete: number; total: number };
  neighbors: string[];
  places: {
    date: string;
    count: number;
    items: { name: string; coordinates: [number, number] }[];
  }[];
};
type Header = {
  schemaVersion: number;
  asOf: string;
  rulesVersion: string;
  boundaryVersion: string;
};
export function assetPath(input: ScopeInput, national: boolean) {
  const { regionId, areaCode, dongCode, metrics } = input;
  const level = dongCode ? "dong" : areaCode ? "area" : "region";
  return (
    "/data/report/" +
    metrics.sourceAsOf +
    "/" +
    (national ? "benchmarks" : regionId + "/" + level + "-" + (dongCode ?? areaCode ?? regionId)) +
    ".json"
  );
}
const numbers = (values: number[], n: number) =>
  Array.isArray(values) && values.length === n && values.every((v) => Number.isFinite(v) && v >= 0);
export function validAsset(raw: unknown, input: ScopeInput, national: boolean) {
  const v = raw as Header & NationalTotals & RegionalAsset;
  const { metrics, regionId, dongCode, areaCode } = input;
  if (
    !v ||
    v.schemaVersion !== 1 ||
    v.rulesVersion !== metrics.rulesVersion ||
    v.boundaryVersion !== metrics.boundaryVersion ||
    v.asOf !== metrics.sourceAsOf
  )
    return false;
  if (national) {
    const p = v.profile;
    return (
      !!p &&
      numbers(p.ages, 9) &&
      numbers(p.sizes, 5) &&
      !!v.regions?.[regionId] &&
      Object.keys(v.regions).length === 16 &&
      metrics.leaves.every((l) => v.leafIds?.[l.code] === l.id) &&
      Object.values(v.regions).every(
        (r) =>
          r?.cells &&
          numbers(r.work ?? [], 3) &&
          Object.values(r.cells).every((t) => numbers(t as number[], 12)),
      )
    );
  }
  return (
    v.regionId === regionId &&
    v.scopeCode === (dongCode ?? areaCode ?? regionId) &&
    v.scopeLevel === (dongCode ? "dong" : areaCode ? "area" : "region") &&
    Array.isArray(v.months) &&
    v.months.length === 121 &&
    v.months.every((m) => /^\d{4}-\d{2}$/.test(m)) &&
    Array.isArray(v.neighbors) &&
    Array.isArray(v.places) &&
    v.places.length === 4 &&
    v.places.every(
      (p) =>
        Array.isArray(p?.items) &&
        p.items.every((row) => typeof row.name === "string" && numbers(row.coordinates, 2)),
    ) &&
    v.transport?.months?.length === 12 &&
    numbers(v.transport.daily, 12) &&
    !!v.summaries?.[""] &&
    Object.values(v.summaries).every(
      (h) =>
        h &&
        numbers(h.stock, 121) &&
        numbers(h.cohort, 6) &&
        h.cohort.every((n, i) => !i || n <= h.cohort[i - 1]) &&
        [h.operating, h.closed].every(
          (t) => t && numbers(t.bins, 6) && (t.median === null || Number.isFinite(t.median)),
        ),
    )
  );
}
