import type { Benchmarks, Metric } from "./benchmarks.ts";
import type { snapshotSummary } from "./reportContract.ts";

export const metricLabels: Record<Metric, [string, string, string, string]> = {
  turnover: ["회전율", "높습니다", "낮습니다", "%"],
  tenure: ["평균 업력", "깁니다", "짧습니다", "년"],
  survival3: ["3년 생존율", "높습니다", "낮습니다", "%"],
  density: ["주민 천 명당 점포 수", "많습니다", "적습니다", "곳"],
  netRate: ["순증률", "높습니다", "낮습니다", "%"],
};
const format = new Intl.NumberFormat("ko-KR");
export const insightPolicy = { minimumPeers: 5, centralDistance: 0.15 };

export function buildInsight(snapshot: ReturnType<typeof snapshotSummary>, comparison: Benchmarks) {
  const fallback = {
    metric: null,
    headline: `최근 12개월 개업 ${format.format(snapshot.open12m)}건 · 폐업 ${format.format(snapshot.close12m)}건`,
    description: `기준일 현재 영업 점포는 ${format.format(snapshot.active)}곳입니다.`,
    difference: null,
  };
  let best:
    | typeof fallback
    | { metric: Metric; headline: string; description: string; difference: number } = fallback;
  let max = insightPolicy.centralDistance;
  for (const { metric, rank, points, baseline } of comparison.distributions) {
    const value = snapshot.comparable[metric];
    if (
      !rank ||
      rank.of < insightPolicy.minimumPeers ||
      value === null ||
      baseline === null ||
      value === baseline
    )
      continue;
    // Midrank for selection only. Shared first place across all peers isn't exceptional.
    const tied = points.filter((p) => p.value === value).length;
    const distance = Math.abs(2 * (rank.at - 1) + tied - 1 - (rank.of - 1)) / (2 * (rank.of - 1));
    if (distance <= max) continue;
    max = distance;
    const [label, high, low, unit] = metricLabels[metric];
    const difference = Number((Number(value.toFixed(1)) - Number(baseline.toFixed(1))).toFixed(1));
    const deltaUnit = unit === "%" ? "%p" : unit;
    const delta =
      difference === 0
        ? `차이 0.1${deltaUnit} 미만`
        : `${difference > 0 ? "+" : ""}${difference.toFixed(1)}${deltaUnit}`;
    best = {
      metric,
      difference,
      headline: `${label}${metric === "density" ? "가" : "이"} ${comparison.base?.name} 평균보다 ${value > baseline ? high : low}`,
      description: `${value.toFixed(1)}${unit} · ${comparison.base?.name} ${baseline.toFixed(1)}${unit} (${delta}) · ${rank.of}곳 중 ${rank.at}위`,
    };
  }
  return best;
}
