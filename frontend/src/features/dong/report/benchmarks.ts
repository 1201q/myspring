import { poolSummary, type buildScopeReport } from "../dongReport.ts";
import { matchingLeafCodes, type PermitTuple } from "../permitMetrics.ts";
import { DISPLAY_CATEGORIES } from "../../../data/displayCategories.ts";
import { comparableMetrics, competitionRank, type comparisonScope } from "./reportContract.ts";

export type ScopeInput = Parameters<typeof buildScopeReport>[0];
export type Metric = keyof ReturnType<typeof comparableMetrics>;
export const metricsOrder: Metric[] = ["turnover", "tenure", "survival3", "density", "netRate"];
type Scope = NonNullable<ReturnType<typeof comparisonScope>>;
type Row = { code: string; name: string; codes: string[] };

// Optional nationwide rollup, keyed by region, using the same leaf dictionary.
export type NationalTotals = {
  profile?: {
    ages: number[];
    sizes: number[];
    agePop: number;
    households: number;
    ageCount: number;
    sizeCount: number;
    total: number;
  };
  neighbors?: Record<string, string[]>;
  sgisYear?: number;
  asOf: string;
  boundaryVersion: string;
  populationMonth: string | null;
  leafIds: Record<number, string>;
  regions: Record<
    string,
    { name: string; cells: Record<string, PermitTuple>; population: number | null; work?: number[] }
  >;
};

export function buildBenchmarks(
  input: ScopeInput,
  scope: Scope,
  selected: string,
  month: string | null,
  national?: NationalTotals,
) {
  const { metrics, boundaries, sigunguData, population, categoryId, regionId } = input;
  const leaves = matchingLeafCodes(metrics.leaves, categoryId ?? "");
  const dongs = boundaries.features.map((f) => f.properties);
  const areas = sigunguData?.features.map((f) => f.properties) ?? [];
  const codes = dongs.map((d) => d.code);
  const byArea = new Map<string, string[]>();
  for (const code of codes) {
    const key = code.slice(0, 5);
    if (!byArea.has(key)) byArea.set(key, []);
    byArea.get(key)!.push(code);
  }
  const monthIndex = month && population ? population.months.indexOf(month) : -1;
  const pop = (code: string) => population?.rows[code]?.[monthIndex]?.population ?? null;
  function summarize(row: Row, cells = metrics.dongs, getPop = pop) {
    const counts = row.codes.map(getPop);
    const total = counts.every((n) => n !== null && n > 0)
      ? counts.reduce<number>((sum, n) => sum + (n ?? 0), 0)
      : null;
    const summary = poolSummary(cells, row.codes, leaves);
    return {
      code: row.code,
      name: row.name,
      summary,
      population: total,
      values: comparableMetrics(summary, total),
    };
  }
  const areaRows = areas.map((a) => ({
    code: a.code,
    name: a.label,
    codes: (a.kind === "si" ? (a.members ?? []) : [a.code]).flatMap((k) => byArea.get(k) ?? []),
    kind: a.kind,
    parent: a.parent,
  }));
  const top = areaRows.filter((a) => a.kind !== "gu");
  const siblings = areaRows.filter((a) => a.kind === "gu" && a.parent === scope.base);
  const dongRows = dongs.map((d) => ({ code: d.code, name: d.name, codes: [d.code] }));
  const region = { code: regionId, name: input.regionName, codes };
  const rows =
    scope.peers === "gu"
      ? siblings
      : scope.peers === "topAreas"
        ? top
        : scope.peers === "dongs"
          ? dongRows
          : [];
  let peers = rows.filter((r) => r.codes.length).map((r) => summarize(r));
  const baseRow = scope.base === regionId ? region : areaRows.find((a) => a.code === scope.base);
  // Industry mix always uses the unfiltered stock, including when a group is selected.
  function groupShares(keys: string[], cells: typeof metrics.dongs) {
    const total = poolSummary(
      cells,
      keys,
      metrics.leaves.map((l) => l.code),
    ).active;
    return new Map(
      DISPLAY_CATEGORIES.map((group) => {
        const count = poolSummary(cells, keys, matchingLeafCodes(metrics.leaves, group.id)).active;
        return [group.id, total ? (count / total) * 100 : null] as const;
      }),
    );
  }
  let baseShares = baseRow ? groupShares(baseRow.codes, metrics.dongs) : null;
  let base = baseRow ? summarize(baseRow) : null;
  if (
    scope.peers === "regions" &&
    national &&
    national.asOf === metrics.sourceAsOf &&
    national.boundaryVersion === metrics.boundaryVersion &&
    national.regions[regionId] &&
    metrics.leaves.every((l) => national.leafIds[l.code] === l.id)
  ) {
    const all = Object.keys(national.regions);
    const cells = Object.fromEntries(all.map((k) => [k, national.regions[k].cells]));
    baseShares = groupShares(all, cells);
    const nationalPop = (k: string) =>
      month === national.populationMonth ? national.regions[k].population : null;
    peers = all.map((k) =>
      summarize({ code: k, name: national.regions[k].name, codes: [k] }, cells, nationalPop),
    );
    base = summarize({ code: "national", name: "전국", codes: all }, cells, nationalPop);
  }
  const children =
    scope.peers === "regions"
      ? top
      : scope.peers !== "dongs"
        ? areaRows.some((a) => a.parent === selected)
          ? areaRows.filter((a) => a.parent === selected)
          : dongRows.filter((d) => d.code.startsWith(selected))
        : [];
  const childRows = children
    .filter((r) => r.codes.length)
    .map((r) => summarize(r))
    .sort((a, b) => b.summary.active - a.summary.active || a.code.localeCompare(b.code));
  const distributions = metricsOrder.map((metric) => {
    const points = peers
      .flatMap((p) => {
        const value = p.values[metric];
        return value === null ? [] : [{ code: p.code, name: p.name, value }];
      })
      .sort((a, b) => b.value - a.value || a.code.localeCompare(b.code));
    const rank = competitionRank(selected, new Map(points.map((p) => [p.code, p.value])));
    return {
      metric,
      rank,
      points: rank ? points : [],
      baseline: base?.values[metric] ?? null,
      validCount: points.length,
    };
  });
  const target = selected === regionId ? region : rows.find((r) => r.code === selected);
  const ageBase =
    scope.ageBase === regionId ? region : areaRows.find((r) => r.code === scope.ageBase);
  return {
    scope,
    base,
    baseShares,
    children: childRows,
    distributions,
    peerCount: peers.length,
    national: base?.code === "national" ? national : undefined,
    peers,
    geography: { target, ageBase, region, rows },
  };
}
export type Benchmarks = ReturnType<typeof buildBenchmarks>;
