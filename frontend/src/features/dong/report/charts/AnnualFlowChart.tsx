import { useRef, useState } from "react";
import { formatCount, formatDelta } from "../../../../lib/format";
import type { AnnualFlowSeries } from "../../../playback/playbackSeries";
import styles from "../../DongReportDrawer.module.css";

export default function AnnualFlowChart({ series }: { series: AnnualFlowSeries }) {
  const { years, partial, maxValue } = series;
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const chartRef = useRef<HTMLDivElement>(null);

  const n = years.length;
  const xOf = (i: number) => (n > 1 ? (i / (n - 1)) * 100 : 50);
  const yOf = (v: number) => (maxValue > 0 ? 100 - (v / maxValue) * 100 : 100);

  const openPts = years.map((pt, i) => `${xOf(i).toFixed(2)},${yOf(pt.open).toFixed(2)}`).join(" ");
  const closePts = years
    .map((pt, i) => `${xOf(i).toFixed(2)},${yOf(pt.close).toFixed(2)}`)
    .join(" ");

  // Segment crossover polygons: teal when open >= close, orange when close > open
  const fills: { points: string; isOpen: boolean }[] = [];
  for (let i = 0; i < n - 1; i++) {
    const a = years[i];
    const b = years[i + 1];
    const x1 = xOf(i);
    const x2 = xOf(i + 1);
    const yo1 = yOf(a.open);
    const yc1 = yOf(a.close);
    const yo2 = yOf(b.open);
    const yc2 = yOf(b.close);
    const d1 = a.open - a.close;
    const d2 = b.open - b.close;
    if ((d1 >= 0 && d2 >= 0) || (d1 <= 0 && d2 <= 0)) {
      fills.push({
        points: `${x1.toFixed(2)},${yo1.toFixed(2)} ${x2.toFixed(2)},${yo2.toFixed(2)} ${x2.toFixed(2)},${yc2.toFixed(2)} ${x1.toFixed(2)},${yc1.toFixed(2)}`,
        isOpen: d1 + d2 >= 0,
      });
    } else {
      const t = d1 / (d1 - d2);
      const xm = x1 + t * (x2 - x1);
      const ym = yo1 + t * (yo2 - yo1);
      fills.push({
        points: `${x1.toFixed(2)},${yo1.toFixed(2)} ${xm.toFixed(2)},${ym.toFixed(2)} ${x1.toFixed(2)},${yc1.toFixed(2)}`,
        isOpen: d1 >= 0,
      });
      fills.push({
        points: `${xm.toFixed(2)},${ym.toFixed(2)} ${x2.toFixed(2)},${yo2.toFixed(2)} ${x2.toFixed(2)},${yc2.toFixed(2)}`,
        isOpen: d2 >= 0,
      });
    }
  }

  const activeIdx = hoverIdx !== null && hoverIdx < n ? hoverIdx : n - 1;
  const active = years[activeIdx];
  const firstYear = years[0].year;
  const lastYear = years[n - 1].year;

  const axisYears: number[] = [firstYear];
  for (let y = Math.ceil((firstYear + 1) / 10) * 10; y < lastYear - 2; y += 10) {
    axisYears.push(y);
  }
  axisYears.push(lastYear);

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = chartRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    setHoverIdx(Math.round(ratio * (n - 1)));
  };

  return (
    <section className={styles.sec}>
      <div className={styles.secHead}>
        <span>장기 개·폐업 추이</span>
        <small className="dn-num">
          {firstYear}~{lastYear}년 · 연간
        </small>
      </div>
      <div className={styles.annualWrap}>
        <div className={`${styles.annualHead} dn-num`}>
          <span className={styles.annualYr}>{active.year}년</span>
          <span className={styles.splitSubOpen}>
            <i className={styles.markOpen} /> 개업 {formatCount(active.open)}
          </span>
          <span>순증 {formatDelta(active.open - active.close)}</span>
          <span className={styles.splitSubClose}>
            <i className={styles.markClose} /> 폐업 {formatCount(active.close)}
          </span>
        </div>
        <div
          ref={chartRef}
          className={styles.annualChart}
          onPointerMove={onPointerMove}
          onPointerLeave={() => setHoverIdx(null)}
        >
          <span className={`${styles.annualMax} dn-num`} aria-hidden="true">
            {formatCount(maxValue)}
          </span>
          <div className={styles.annualPlot}>
            <svg
              className={styles.annualSvg}
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              role="img"
              aria-label={`${firstYear}년부터 ${lastYear}년까지 연간 개업·폐업 추이 선 그래프`}
            >
              <line
                x1={0}
                y1={0}
                x2={100}
                y2={0}
                stroke="var(--divider)"
                strokeWidth={1}
                strokeDasharray="2 2"
                vectorEffect="non-scaling-stroke"
              />
              <line
                x1={0}
                y1={50}
                x2={100}
                y2={50}
                stroke="var(--divider)"
                strokeWidth={1}
                strokeDasharray="2 2"
                vectorEffect="non-scaling-stroke"
              />
              <line
                x1={0}
                y1={100}
                x2={100}
                y2={100}
                stroke="var(--divider)"
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
              {fills.map((f, i) => (
                <polygon
                  key={i}
                  points={f.points}
                  fill={f.isOpen ? "var(--open-ink)" : "var(--close-ink)"}
                  fillOpacity={0.14}
                />
              ))}
              <polyline
                points={openPts}
                fill="none"
                stroke="var(--open-ink)"
                strokeWidth={1.75}
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
              <polyline
                points={closePts}
                fill="none"
                stroke="var(--close-ink)"
                strokeWidth={1.75}
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            {hoverIdx !== null && (
              <>
                <span
                  className={styles.annualGuide}
                  style={{ left: `${xOf(activeIdx)}%` }}
                  aria-hidden="true"
                />
                <i
                  className={`${styles.annualDot} ${styles.annualDotOpen}`}
                  style={{ left: `${xOf(activeIdx)}%`, top: `${yOf(active.open)}%` }}
                  aria-hidden="true"
                />
                <i
                  className={`${styles.annualDot} ${styles.annualDotClose}`}
                  style={{ left: `${xOf(activeIdx)}%`, top: `${yOf(active.close)}%` }}
                  aria-hidden="true"
                />
              </>
            )}
          </div>
        </div>
        <div className={`${styles.annualAxis} dn-num`} aria-hidden="true">
          {axisYears.map((y) => (
            <span key={y}>{y}</span>
          ))}
        </div>
        {partial && (
          <p className={`${styles.annualPartial} dn-num`}>
            {partial.year}년 1~{partial.months}월 누적 · 개업 {formatCount(partial.open)} · 폐업{" "}
            {formatCount(partial.close)} ({formatDelta(partial.open - partial.close)})
          </p>
        )}
      </div>
    </section>
  );
}
