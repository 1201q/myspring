import type { DongReportModel } from "../dongReport.ts";
import { dongLedgerMapValue, MIN_TURNOVER_ACTIVE } from "../permitMetrics.ts";
import type { SigunguProperties } from "../../../data/sigungu.ts";

// Snapshot figures are independent of the playback cursor and completed calendar months.
export function snapshotSummary(report: DongReportModel) {
  const { summary: s, population, asOf, scopeId } = report;
  const net12m = s.open12m - s.close12m;
  return {
    asOf,
    windowMonths: 12,
    populationMonth: report.demographics?.month.replace(".", "-") ?? null,
    scopeId,
    active: s.active,
    open12m: s.open12m,
    close12m: s.close12m,
    net12m,
    denominators: { active: s.active, tenure: s.tenureCount, survival3: s.c3, population },
    // Only eligible values enter comparison distributions. Raw counts remain available.
    comparable: comparableMetrics(s, population),
  };
}

export function comparableMetrics(s: DongReportModel["summary"], population: number | null) {
  const net12m = s.open12m - s.close12m;
  return {
    turnover: dongLedgerMapValue("turnover", s, population),
    tenure: s.tenureCount > 0 ? s.avgTenureYears : null,
    survival3: dongLedgerMapValue("survival3", s, population),
    density: dongLedgerMapValue("density", s, population),
    netRate: s.active >= MIN_TURNOVER_ACTIVE ? (net12m / s.active) * 100 : null,
  };
}

export function comparisonScope(
  level: DongReportModel["scopeLevel"],
  regionId: string,
  area: Pick<SigunguProperties, "code" | "kind" | "parent"> | null,
) {
  if (level === "region") return { base: "national", peers: "regions", ageBase: "national" };
  if (!area) return null;
  if (level === "dong") return { base: regionId, peers: "dongs", ageBase: area.code };
  if (area.kind === "gu") {
    return area.parent ? { base: area.parent, peers: "gu", ageBase: area.parent } : null;
  }
  return { base: regionId, peers: "topAreas", ageBase: regionId };
}

// One row per peer code, already scoped to the same snapshot and category.
export function competitionRank(code: string, values: ReadonlyMap<string, number | null>) {
  const me = values.get(code);
  if (me == null || !Number.isFinite(me)) return null;
  let at = 1;
  let of = 0;
  for (const value of values.values()) {
    if (value == null || !Number.isFinite(value)) continue;
    of++;
    if (value > me) at++;
  }
  return of > 1 ? { at, of } : null;
}
