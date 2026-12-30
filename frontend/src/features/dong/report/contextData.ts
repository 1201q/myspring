import type { ScopeInput, Benchmarks } from "./benchmarks.ts";
import { metricsOrder } from "./benchmarks.ts";
import type { ReadyReport } from "./reportModel.ts";
import type { SgisDongEconomyFile } from "../useDongEconomyContext.ts";
import type { Polygon, MultiPolygon } from "geojson";
import { ringBounds, polygonsOf } from "../../../lib/geo.ts";

export function demographics(input: ScopeInput, model: ReadyReport) {
  const { target, ageBase, region } = model.comparison.geography;
  const month = model.snapshot.populationMonth;
  const data = input.population;
  if (!data || !month || !target) return null;
  const index = data.months.indexOf(month);
  if (index < 0) return null;
  function totals(codes: string[], key: "ages" | "householdSizes") {
    const counts = Array<number>(key === "ages" ? 9 : 5).fill(0);
    let denominator = 0,
      coverage = 0;
    for (const code of codes) {
      const row = data!.rows[code]?.[index];
      const values = row?.[key],
        n = key === "ages" ? row?.population : row?.households;
      if (
        !values ||
        !n ||
        values.length < counts.length ||
        values.some((x) => x < 0 || !Number.isFinite(x))
      )
        continue;
      denominator += n;
      coverage++;
      values.forEach((value, i) => {
        counts[Math.min(i, counts.length - 1)] += value;
      });
    }
    return denominator
      ? {
          counts,
          shares: counts.map((v) => (100 * v) / denominator),
          coverage,
          total: codes.length,
          denominator,
        }
      : null;
  }
  const group = (codes: string[]) => ({
    ages: totals(codes, "ages"),
    sizes: totals(codes, "householdSizes"),
  });
  const national = model.comparison.national;
  const profile = national?.populationMonth === month ? national.profile : null;
  const pooled = (counts: number[], denominator: number, coverage: number) =>
    denominator > 0
      ? {
          counts,
          denominator,
          coverage,
          total: profile!.total,
          shares: counts.map((v) => (100 * v) / denominator),
        }
      : null;
  const distinctAgeBase = ageBase && ageBase.codes.length > target.codes.length;
  return {
    current: group(target.codes),
    parent: distinctAgeBase
      ? { name: ageBase.name, ...group(ageBase.codes) }
      : profile && model.comparison.peerCount > 1
        ? {
            name: "전국",
            ages: pooled(profile.ages, profile.agePop, profile.ageCount),
            sizes: pooled(profile.sizes, profile.households, profile.sizeCount),
          }
        : null,
    region: model.level === "dong" ? { name: region.name, ...group(region.codes) } : null,
  };
}

export function jobs(comparison: Benchmarks, source?: SgisDongEconomyFile | null) {
  const { target, rows } = comparison.geography;
  if (!source || !target) return null;
  const pool = (codes: string[]) => {
    let workers = 0,
      pop = 0,
      businesses = 0,
      coverage = 0;
    for (const code of codes) {
      const row = source.dongs[code];
      if (!row || !(row[2] > 0) || !row.every((v) => Number.isFinite(v) && v >= 0)) continue;
      businesses += row[0];
      workers += row[1];
      pop += row[2];
      coverage++;
    }
    return pop
      ? { workers, businesses, pop, coverage, total: codes.length, ratio: (100 * workers) / pop }
      : null;
  };
  const current = pool(target.codes);
  if (!current) return null;
  const national = comparison.national;
  const points = (
    national?.sgisYear === source.year
      ? Object.entries(national.regions).flatMap(([code, row]) =>
          row.work && row.work[2] > 0
            ? [{ code, name: row.name, value: (100 * row.work[1]) / row.work[2] }]
            : [],
        )
      : rows.flatMap((r) => {
          const stats = pool(r.codes);
          return stats ? [{ code: r.code, name: r.name, value: stats.ratio }] : [];
        })
  ).sort((a, b) => b.value - a.value || a.code.localeCompare(b.code));
  const n = points.length;
  const median =
    n > 1 ? (points[Math.floor(n / 2)].value + points[Math.floor((n - 1) / 2)].value) / 2 : null;
  return { ...current, year: source.year, points, median };
}

export function similarRegions(comparison: Benchmarks, selected: string) {
  const rows = comparison.peers.filter((r) =>
    metricsOrder.every((m) => Number.isFinite(r.values[m])),
  );
  const ranks = metricsOrder.map((metric) => {
    const sorted = rows.map((r) => r.values[metric]!).sort((a, b) => b - a);
    const rank = new Map<number, number>();
    sorted.forEach((v, i) => {
      if (!rank.has(v)) rank.set(v, i + 1);
    });
    return rank;
  });
  const self = rows.find((r) => r.code === selected);
  if (!self) return [];
  return rows
    .filter((r) => r !== self)
    .map((r) => ({
      ...r,
      distance: metricsOrder.reduce(
        (sum, m, i) => sum + Math.abs(ranks[i].get(self.values[m]!)! - ranks[i].get(r.values[m]!)!),
        0,
      ),
    }))
    .sort((a, b) => a.distance - b.distance || a.code.localeCompare(b.code))
    .slice(0, 3);
}

// Shared vertices alone (e.g. at a crossroads) do not establish adjacency.
export function edges(g: Polygon | MultiPolygon, visit: (edge: string) => boolean) {
  for (const polygon of g.type === "Polygon" ? [g.coordinates] : g.coordinates) {
    for (const ring of polygon) {
      for (let i = 1; i < ring.length; i++) {
        const a = ring[i - 1].join(","),
          b = ring[i].join(",");
        if (a !== b && visit(a < b ? a + ";" + b : b + ";" + a)) return true;
      }
    }
  }
  return false;
}
export function adjacentRegions(input: ScopeInput, model: ReadyReport) {
  const features = model.level === "dong" ? input.boundaries.features : input.sigunguData?.features;
  if (!features || model.level === "region") return [];
  const target = features.find((f) => f.properties.code === model.code);
  if (!target) return [];
  const bounds = (g: Polygon | MultiPolygon) => ringBounds(polygonsOf(g).map((p) => p[0]));
  const [w, s, e, n] = bounds(target.geometry);
  const border = new Set<string>();
  edges(target.geometry, (k) => {
    border.add(k);
    return false;
  });
  const peers = new Map(model.comparison.peers.map((p) => [p.code, p]));
  return features
    .flatMap((f) => {
      const peer = peers.get(f.properties.code);
      if (!peer || peer.code === model.code) return [];
      const [left, bottom, right, top] = bounds(f.geometry);
      if (left > e || bottom > n || right < w || top < s) return [];
      return edges(f.geometry, (k) => border.has(k)) ? [peer] : [];
    })
    .sort((a, b) => a.code.localeCompare(b.code));
}
