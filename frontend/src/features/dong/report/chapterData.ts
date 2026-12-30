import type { ReadyReport } from "./reportModel.ts";
import type { DongLedgerSummary } from "../permitMetrics.ts";
import { MIN_SURVIVAL_COHORT } from "../permitMetrics.ts";

export function childStats({ comparison, snapshot }: ReadyReport) {
  const rows = comparison.children.map(({ code, name, summary: s }) => ({
    code,
    name,
    active: s.active,
    share: snapshot.active ? (s.active / snapshot.active) * 100 : null,
    net: s.open12m - s.close12m,
  }));
  const top = rows.slice(0, 3).reduce((n, r) => n + r.active, 0);
  const up = rows.filter((r) => r.net > 0).length,
    down = rows.filter((r) => r.net < 0).length;
  return {
    rows,
    top,
    concentration: rows.length > 3 && snapshot.active ? (top / snapshot.active) * 100 : null,
    up,
    down,
    flat: rows.length - up - down,
  };
}

export function industryStats({ report, comparison, thresholds }: ReadyReport) {
  const rows = report.categories
    .map((c) => {
      const reference = comparison.baseShares?.get(c.id) ?? null;
      const ratio =
        !c.excludeFromRank && c.active >= thresholds.active && reference !== null && reference > 0
          ? c.share / reference
          : null;
      return { ...c, reference, ratio };
    })
    .sort((a, b) => b.active - a.active || a.id.localeCompare(b.id));
  const strongest = rows
    .filter((c) => c.ratio !== null && c.ratio >= 1.05)
    .sort((a, b) => b.ratio! - a.ratio!)[0];
  return { rows, strongest, maxChange: Math.max(1, ...rows.map((r) => Math.abs(r.net12m))) };
}

export function survivalRows(summary: DongLedgerSummary, base?: DongLedgerSummary) {
  return ([1, 3, 5] as const).map((year) => {
    const c = `c${year}` as const,
      s = `s${year}` as const,
      rate = `survival${year}` as const;
    return {
      year,
      count: summary[c],
      survivors: summary[s],
      value: summary[c] >= MIN_SURVIVAL_COHORT ? summary[rate] : null,
      reference: base && base[c] >= MIN_SURVIVAL_COHORT ? base[rate] : null,
    };
  });
}
