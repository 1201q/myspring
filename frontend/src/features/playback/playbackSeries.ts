// 재생 타임라인 도우미: 월 라벨과 스파크라인에 쓰는 구간별 개업·폐업 계열.
// 월 인덱스는 재생 manifest처럼 1990-01 = 0부터 셉니다.

import { countIndex } from "../../lib/monthlyCounts.ts";

export const monthYear = (m: number) => 1990 + Math.floor(m / 12);
export const monthNumber = (m: number) => (m % 12) + 1;
/** "2024.03" */
export const formatMonth = (m: number) =>
  `${monthYear(m)}.${String(monthNumber(m)).padStart(2, "0")}`;
export const monthIndex = (year: number, month: number) => (year - 1990) * 12 + month - 1;

type CountsManifest = {
  minMonth: number;
  maxMonth: number;
  categories: unknown[];
  monthlyCounts: number[];
};
export type ActivitySeries = {
  binSize: number;
  start: number;
  opens: number[];
  closes: number[];
  max: number;
};

/**
 * 주어진 업종 코드의 개업·폐업을 manifest의 첫 달부터 `binSize`개월 구간으로 합칩니다.
 * 마지막 구간은 더 짧을 수 있습니다.
 */
export function activitySeries(
  manifest: CountsManifest,
  codes: number[],
  binSize = 3,
): ActivitySeries {
  const n = manifest.categories.length;
  const months = manifest.maxMonth - manifest.minMonth + 1;
  const bins = Math.ceil(months / binSize);
  const opens = new Array<number>(bins).fill(0);
  const closes = new Array<number>(bins).fill(0);
  for (let t = 0; t < months; t++) {
    const bin = Math.floor(t / binSize);
    for (const code of codes) {
      opens[bin] += manifest.monthlyCounts[countIndex(t, 0, n, code)] ?? 0;
      closes[bin] += manifest.monthlyCounts[countIndex(t, 1, n, code)] ?? 0;
    }
  }
  let max = 0;
  for (let i = 0; i < bins; i++) max = Math.max(max, opens[i], closes[i]);
  return { binSize, start: manifest.minMonth, opens, closes, max };
}

export type AnnualFlowPoint = {
  year: number;
  open: number;
  close: number;
  months: number;
};

export type AnnualFlowSeries = {
  /** 12개월이 모두 집계된 완전 연도별 개·폐업 합계(1990~). */
  years: AnnualFlowPoint[];
  /** 마지막 연도가 12개월 미만일 때의 누적치. */
  partial: AnnualFlowPoint | null;
  maxValue: number;
};

/**
 * 월별 개·폐업 배열(`monthlyCounts`)을 연도별 합계로 집계합니다.
 * 12개월이 모두 채워진 완전 연도는 `years`에, 마지막 미완성 연도는 `partial`에 분리합니다.
 */
export function buildAnnualFlowSeries(
  monthlyCounts: number[] | null,
  minMonth: number,
  maxCompleteMonth: number,
  categoryCount: number,
  codes: number[],
): AnnualFlowSeries | null {
  if (!monthlyCounts || categoryCount <= 0 || !codes.length || maxCompleteMonth < minMonth) {
    return null;
  }
  const byYear = new Map<number, AnnualFlowPoint>();
  for (let m = minMonth; m <= maxCompleteMonth; m++) {
    const offset = m - minMonth;
    let open = 0;
    let close = 0;
    for (const c of codes) {
      open += monthlyCounts[countIndex(offset, 0, categoryCount, c)] ?? 0;
      close += monthlyCounts[countIndex(offset, 1, categoryCount, c)] ?? 0;
    }
    const year = monthYear(m);
    const entry = byYear.get(year);
    if (entry) {
      entry.open += open;
      entry.close += close;
      entry.months += 1;
    } else {
      byYear.set(year, { year, open, close, months: 1 });
    }
  }
  const all = [...byYear.values()].sort((a, b) => a.year - b.year);
  if (!all.length) return null;
  const last = all[all.length - 1];
  const partial = last.months < 12 ? last : null;
  const years = all.filter((pt) => pt.months === 12);
  if (years.length < 2) return null;
  let maxValue = 1;
  for (const pt of years) {
    if (pt.open > maxValue) maxValue = pt.open;
    if (pt.close > maxValue) maxValue = pt.close;
  }
  return { years, partial, maxValue };
}
