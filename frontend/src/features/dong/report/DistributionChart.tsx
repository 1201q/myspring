import { useState } from "react";
import type { Benchmarks } from "./benchmarks";
import { metricLabels } from "./insights";
import s from "./Report.module.css";

type Distribution = Benchmarks["distributions"][number];
export default function DistributionChart({
  data,
  code,
  base,
  onPick,
}: {
  data: Distribution;
  code: string;
  base: string;
  onPick?: (code: string) => void;
}) {
  const [peek, setPeek] = useState<string | null>(null);
  const { points, metric, baseline } = data;
  const [label, , , unit] = metricLabels[metric];
  const index = Math.max(
    0,
    points.findIndex((p) => p.code === (peek ?? code)),
  );
  const current = points[index];
  if (!current) return null;
  const min = Math.min(points.at(-1)!.value, baseline ?? Infinity);
  const max = Math.max(points[0].value, baseline ?? -Infinity);
  // Keep atypical districts visible without squeezing the central half into one column.
  const q = (fraction: number) => points[Math.floor((points.length - 1) * fraction)].value;
  const spread = q(0.25) - q(0.75);
  const compressed = spread > 0 && max - min > 8 * spread;
  const scale = (v: number) => (compressed ? Math.asinh((v - q(0.5)) / spread) : v);
  const x = (v: number) =>
    max === min ? 142 : 6 + (272 * (scale(v) - scale(min))) / (scale(max) - scale(min));
  const sparse = points.length <= 40;
  const binWidth = sparse ? 6 : 4;
  const bins = new Map<number, number>();
  const dots = points.map((p) => {
    const col = Math.round((x(p.value) - 6) / binWidth);
    const row = bins.get(col) ?? 0;
    bins.set(col, row + 1);
    return { ...p, x: 6 + col * binWidth, row };
  });
  const step = Math.min(sparse ? 6 : 4, 59 / Math.max(...bins.values()));
  const y = (row: number) => 76 - row * step;
  const text = current.name + " " + current.value.toFixed(1) + unit;
  return (
    <div className={s.distribution}>
      <div className={s.legend}>
        <span>
          {base} · {points.length}곳{compressed ? " · 축 압축" : " 분포"}
        </span>
        {peek && peek !== code && onPick ? (
          <button onClick={() => onPick(current.code)}>{text} ↗</button>
        ) : (
          <strong>{text}</strong>
        )}
      </div>
      <svg
        viewBox="0 0 284 94"
        role="slider"
        tabIndex={0}
        aria-label={label + " 지역 분포"}
        aria-valuemin={1}
        aria-valuemax={points.length}
        aria-valuenow={points.length - index}
        aria-valuetext={text}
        onKeyDown={(e) => {
          if (e.key === "Escape" && peek !== null) {
            e.stopPropagation();
            setPeek(null);
          } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
            e.preventDefault();
            setPeek(
              points[
                Math.min(points.length - 1, Math.max(0, index + (e.key === "ArrowLeft" ? 1 : -1)))
              ].code,
            );
          }
        }}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const px = ((e.clientX - rect.left) * 284) / rect.width,
            py = ((e.clientY - rect.top) * 94) / rect.height;
          const distance = (p: (typeof dots)[number]) => Math.hypot(p.x - px, y(p.row) - py);
          setPeek(dots.reduce((a, b) => (distance(a) < distance(b) ? a : b)).code);
        }}
      >
        <path d="M0 80H284" stroke="currentColor" opacity=".35" />
        {baseline !== null && (
          <path
            d={`M${x(baseline)} 7V80`}
            stroke="currentColor"
            strokeDasharray="2 2"
            opacity=".65"
          />
        )}
        {dots.map((p) => (
          <circle
            key={p.code}
            cx={p.x}
            cy={y(p.row)}
            r={Math.min(sparse ? 2.5 : 1.55, step * 0.44)}
            fill="currentColor"
            opacity={sparse ? ".55" : ".38"}
          />
        ))}
        {dots
          .filter((p) => p.code === code || p.code === peek)
          .map((p) => (
            <g key={p.code}>
              <path d={`M${p.x} 4V${y(p.row)}`} stroke="currentColor" opacity=".6" />
              <circle
                cx={p.x}
                cy={y(p.row)}
                r="4.5"
                fill={p.code === code ? "#3684f4" : "currentColor"}
                stroke="var(--surface)"
              />
            </g>
          ))}
        <text y="93" fontSize="10" fill="currentColor">
          낮음
        </text>
        <text x="284" y="93" textAnchor="end" fontSize="10" fill="currentColor">
          높음
        </text>
        {baseline !== null && (
          <text x="142" y="93" textAnchor="middle" fontSize="10" fill="currentColor">
            {base} {baseline.toFixed(1)}
            {unit}
          </text>
        )}
      </svg>
    </div>
  );
}
