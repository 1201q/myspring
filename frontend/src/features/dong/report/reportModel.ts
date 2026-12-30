import type { DongReportModel } from "../dongReport.ts";
import type { DongDetail } from "../dongStatistics.ts";
import type { AnnualFlowSeries } from "../../playback/playbackSeries.ts";
import {
  MIN_TURNOVER_ACTIVE,
  MIN_SURVIVAL_COHORT,
  MIN_DENSITY_POPULATION,
} from "../permitMetrics.ts";
import { comparisonScope, snapshotSummary } from "./reportContract.ts";
import { buildBenchmarks, type ScopeInput, type NationalTotals } from "./benchmarks.ts";
import { buildInsight } from "./insights.ts";

export function reportKey(input: ScopeInput) {
  return JSON.stringify([
    input.regionId,
    input.areaCode,
    input.dongCode,
    input.categoryId ?? "",
    input.metrics.boundaryVersion,
    input.metrics.sourceAsOf,
  ]);
}
export type Playback = {
  key: string;
  currentMonth: number;
  includeTemporary: boolean;
  detail: DongDetail | null;
  annualFlow: AnnualFlowSeries | null;
};

export function buildReportModel(
  input: ScopeInput,
  report: DongReportModel | null,
  national?: NationalTotals,
) {
  const { regionId, areaCode, dongCode, sigunguData, boundaries, metrics, population } = input;
  const key = reportKey(input);
  const loading = { status: "loading" as const, key };
  const level = dongCode ? "dong" : areaCode ? "area" : "region";
  const code = dongCode ?? areaCode ?? regionId;
  if (
    !report ||
    report.code !== code ||
    report.scopeLevel !== level ||
    report.regionName !== input.regionName ||
    report.scopeId !== (input.categoryId ?? "") ||
    report.asOf !== metrics.sourceAsOf ||
    metrics.regionId !== regionId ||
    metrics.windowMonths !== 12 ||
    (population &&
      (population.regionId !== regionId ||
        population.boundaryVersion !== metrics.boundaryVersion)) ||
    !sigunguData ||
    !boundaries.features.length
  )
    return loading;
  const areas = sigunguData.features.map((f) => f.properties);
  const area = areas.find((a) => a.code === areaCode) ?? null;
  const leafCodes = new Set(areas.filter((a) => a.kind !== "si").map((a) => a.code));
  if (
    (areaCode && !area) ||
    (dongCode &&
      (!area ||
        dongCode.slice(0, 5) !== area.code ||
        !boundaries.features.some((f) => f.properties.code === dongCode))) ||
    (area?.kind === "gu" &&
      !areas.some(
        (a) => a.kind === "si" && a.code === area.parent && a.members?.includes(area.code),
      )) ||
    areas.some((a) => a.boundaryVersion !== metrics.boundaryVersion) ||
    boundaries.features.some(
      ({ properties: p }) =>
        p.boundaryVersion !== metrics.boundaryVersion ||
        !leafCodes.has(p.code.slice(0, 5)) ||
        !metrics.dongs[p.code],
    )
  )
    return loading;
  const scope = comparisonScope(level, regionId, area);
  if (!scope) return loading;
  const snapshot = snapshotSummary(report);
  const comparison = buildBenchmarks(input, scope, code, snapshot.populationMonth, national);
  return {
    status: "ready" as const,
    key,
    level,
    code,
    regionId,
    areaCode,
    dongCode,
    filter: { id: report.scopeId, label: report.scopeLabel },
    snapshot,
    comparison,
    thresholds: {
      active: MIN_TURNOVER_ACTIVE,
      cohort: MIN_SURVIVAL_COHORT,
      population: MIN_DENSITY_POPULATION,
    },
    insight: buildInsight(snapshot, comparison),
    report,
  };
}

export type ReportModel = ReturnType<typeof buildReportModel>;
export type ReadyReport = Extract<ReportModel, { status: "ready" }>;
export type FlowInput = Playback & {
  full: boolean;
  pending: boolean;
  error: string;
  requestHistory: () => void;
};

/**
 * Builds the playback flow input for the active report scope, suppressing
 * detail/annual series whenever the playback dataset belongs to another region
 * or sub-scope aggregation is still pending.
 */
export function buildPreviewFlow(params: {
  input: ScopeInput;
  datasetRegionId: string;
  tier: "recent" | "full";
  currentMonth: number;
  includeTemporary: boolean;
  detail: DongDetail | null;
  annualFlow: AnnualFlowSeries | null;
  areaPending: boolean;
  historyPending: boolean;
  upgrading: boolean;
  dongError: string;
  datasetError: string;
  requestHistory: () => void;
}): FlowInput | null {
  const { input, datasetRegionId, tier, areaPending, historyPending, upgrading } = params;
  if (datasetRegionId !== input.regionId) return null;
  const hasSubScope = Boolean(input.areaCode || input.dongCode);
  const scopePending = areaPending || historyPending || (Boolean(input.dongCode) && !params.detail);
  const full = tier === "full";
  return {
    key: reportKey(input),
    currentMonth: params.currentMonth,
    includeTemporary: params.includeTemporary,
    detail: scopePending ? null : params.detail,
    annualFlow: full && !scopePending ? params.annualFlow : null,
    full,
    pending: scopePending || upgrading,
    error: params.datasetError || (hasSubScope ? params.dongError : "") || "",
    requestHistory: params.requestHistory,
  };
}

// Keep cursor changes cheap. Key is captured when the playback detail was requested.
export function reportPlayback(
  model: ReportModel,
  currentMonth: number,
  includeTemporary: boolean,
  data: Playback | null,
) {
  if (
    model.status !== "ready" ||
    !data ||
    data.key !== model.key ||
    data.currentMonth !== currentMonth ||
    data.includeTemporary !== includeTemporary
  )
    return null;
  const months = data.detail?.months.slice(-12) ?? [];
  return {
    currentMonth,
    includeTemporary,
    annualFlow: data.annualFlow,
    monthly: months.length
      ? {
          months,
          from: currentMonth - months.length + 1,
          open: months.reduce((sum, [o]) => sum + o, 0),
          close: months.reduce((sum, [, c]) => sum + c, 0),
        }
      : null,
  };
}
