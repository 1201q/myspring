import { useEffect, useMemo, useState } from "react";
import {
  activitySeries,
  buildAnnualFlowSeries,
  formatMonth,
} from "../src/features/playback/playbackSeries";
import { sumRange } from "../src/lib/monthlyCounts";
import type { DongReportModel } from "../src/features/dong/dongReport";
import { categories, maxMonth as initialMonth, sampleValue } from "./fixtures";
import { monthIndex } from "../src/features/playback/playbackSeries";
const maxMonth = monthIndex(2026, 11);

export function usePlayback(report: DongReportModel, category: string, temporary: boolean) {
  const [current, setCurrent] = useState(initialMonth);
  const [unit, setUnit] = useState(3);
  const [speed, setSpeed] = useState(1);
  const [playing, setPlaying] = useState(false);
  const from = unit ? Math.max(0, current - unit + 1) : 0;
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setCurrent((month) => (month === maxMonth ? 0 : month + 1));
    }, 850 / speed);
    return () => window.clearInterval(timer);
  }, [playing, speed]);
  const counts = useMemo(() => {
    const values: number[] = [];
    for (let month = 0; month <= maxMonth; month++) {
      const trend = (0.2 + (month / maxMonth) * 0.8) * (temporary ? 1.12 : 1);
      for (const key of ["open12m", "close12m"] as const) {
        for (const [i, item] of report.categories.entries()) {
          const factor = 0.65 + sampleValue(month * 3 + i + (key === "open12m" ? 0 : 50)) * 0.7;
          values.push(Math.round((item[key] * trend * factor) / 12));
        }
      }
    }
    return values;
  }, [report, temporary]);
  const codes = useMemo(
    () => report.categories.flatMap((item, i) => (!category || item.id === category ? [i] : [])),
    [report.categories, category],
  );
  const n = categories.length;
  const series = useMemo(() => {
    const manifest = {
      minMonth: 0,
      maxMonth,
      categories: report.categories,
      monthlyCounts: counts,
    };
    return activitySeries(manifest, codes);
  }, [counts, codes, report.categories]);
  const annualFlow = useMemo(
    () => buildAnnualFlowSeries(counts, 0, maxMonth, n, codes),
    [counts, n, codes],
  );
  const categoryCounts = new Map(
    report.categories.map((item, i) => [item.id, sumRange(counts, n, from, current, i).open]),
  );
  const totals = (first: number, last: number) =>
    codes.reduce(
      (sum, i) => {
        const next = sumRange(counts, n, first, last, i);
        return { open: sum.open + next.open, close: sum.close + next.close };
      },
      { open: 0, close: 0 },
    );
  const { open, close } = totals(from, current);
  const detail = {
    months: Array.from({ length: Math.min(12, current + 1) }, (_, i): [number, number] => {
      const month = Math.max(0, current - 11) + i;
      const value = totals(month, month);
      return [value.open, value.close];
    }),
  };
  const seek = (month: number) => {
    setPlaying(false);
    setCurrent(Math.min(maxMonth, Math.max(0, month)));
  };
  return {
    categoryCounts,
    detail,
    annualFlow,
    setPlaying,
    period:
      from === current ? formatMonth(current) : formatMonth(from) + " – " + formatMonth(current),
    bar: {
      min: 0,
      max: maxMonth,
      current,
      from,
      unit,
      speed,
      playing,
      series,
      opens: open,
      closes: close,
      onTogglePlay: () => setPlaying(!playing),
      onSeek: seek,
      onStep: (direction: number) => seek(current + direction),
      onSpeedChange: setSpeed,
      onUnitChange: setUnit,
    },
  };
}
