import { useState } from "react";
import { formatCount } from "../../../../lib/format";
import type { RegionalAsset } from "../reportAssets";
import s from "../Community.module.css";

function Curve({ values, labels, unit }: { values: number[]; labels: string[]; unit: string }) {
  const [picked, set] = useState(values.length - 1);
  const i = Math.min(picked, values.length - 1);
  const min = Math.min(...values),
    max = Math.max(...values);
  const x = (j: number) => (284 * j) / (values.length - 1);
  const y = (v: number) => 80 - ((v - min) * 68) / Math.max(max - min, 1);
  return (
    <>
      <div className={s.pair}>
        {labels[i]}
        <strong>
          {values[i].toLocaleString("ko-KR", { maximumFractionDigits: 1 })}
          {unit}
        </strong>
      </div>
      <svg
        className={s.plot}
        style={{ overflow: "visible" }}
        viewBox="0 0 284 108"
        role="slider"
        tabIndex={0}
        aria-label={labels[i] + " " + values[i].toFixed(1) + unit}
        aria-valuenow={i}
        aria-valuemin={0}
        aria-valuemax={values.length - 1}
        onKeyDown={(e) => {
          if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
            e.preventDefault();
            set(Math.max(0, Math.min(values.length - 1, i + (e.key === "ArrowLeft" ? -1 : 1))));
          }
        }}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          set(
            Math.max(
              0,
              Math.min(
                values.length - 1,
                Math.round(((e.clientX - rect.left) / rect.width) * (values.length - 1)),
              ),
            ),
          );
        }}
      >
        <path d="M0 89H284" stroke="var(--divider)" />
        <polyline
          fill="none"
          stroke="var(--accent)"
          strokeWidth="2"
          points={values.map((v, j) => x(j) + "," + y(v)).join(" ")}
        />
        {values.map((v, j) => (
          <circle key={j} cx={x(j)} cy={y(v)} r={i === j ? 4 : 2} fill="var(--accent)" />
        ))}
        <text y="104" fontSize="11" fill="currentColor">
          {labels[0]}
        </text>
        <text x="284" y="104" textAnchor="end" fontSize="11" fill="currentColor">
          {labels.at(-1)}
        </text>
      </svg>
    </>
  );
}
export function Rail({ asset }: { asset: RegionalAsset }) {
  const t = asset.transport;
  if (!t.total) return null;
  return (
    <>
      <h4>도시철도 일평균 승하차</h4>
      {t.complete ? (
        <Curve values={t.daily} labels={t.months} unit="건" />
      ) : (
        <p>12개월 연속 자료가 없습니다.</p>
      )}
      <small>
        자료가 연결된 {t.total}개 중 12개월 집계가 가능한 {t.complete}개 역별 자료 기준입니다. 월별
        승하차 합을 각 역의 집계일 수로 나눈 뒤 합산했습니다. 환승 등 중복이 포함될 수 있습니다.
      </small>
    </>
  );
}
export default function History({
  asset,
  filter,
  stock,
}: {
  asset: RegionalAsset;
  filter: string;
  stock?: boolean;
}) {
  const h = asset.summaries[filter];
  if (!h) return null;
  if (stock) {
    const labels = asset.months.filter((_, i) => i % 12 === 0);
    const values = h.stock.filter((_, i) => i % 12 === 0);
    const peak = Math.max(...values);
    return (
      <>
        <h4>영업 점포 10년 추이</h4>
        <Curve labels={labels} values={values} unit="곳" />
        <p>
          같은 달 기준 최고점 · {labels[values.indexOf(peak)]} {formatCount(peak)}곳
        </p>
        <p>
          {[1, 3, 5]
            .map((n) => {
              const diff = values[10] - values[10 - n];
              return n + "년 전 대비 " + (diff > 0 ? "+" : "") + formatCount(diff) + "곳";
            })
            .join(" · ")}
        </p>
        <small>
          인허가 CSV의 같은 달 말일 기준입니다. 날짜가 불명확한 기록과 한시 영업을 제외해 상단
          집계와 차이가 있습니다.
        </small>
      </>
    );
  }
  return (
    <>
      <h4>같은 개업 집단의 5년 생존율</h4>
      {h.cohort[0] >= 10 ? (
        <>
          <p>기준일 10년 전부터 5년 전까지 개업한 {formatCount(h.cohort[0])}곳을 추적했습니다.</p>
          <Curve
            labels={["개업", "1년", "2년", "3년", "4년", "5년"]}
            values={h.cohort.map((v) => (100 * v) / h.cohort[0])}
            unit="%"
          />
        </>
      ) : (
        <p>관찰 표본 10곳 미만</p>
      )}
      <details className={s.fold}>
        <summary>영업 중·폐업 점포의 업력 분포</summary>
        {[h.operating, h.closed].map((group, i) => (
          <div key={i}>
            <h4>
              {i ? "최근 5년 폐업" : "영업 중"} · 중앙값{" "}
              {group.median === null ? "—" : group.median + "개월"}
            </h4>
            {group.bins.map((n, j) => (
              <div key={j} className={s.pair}>
                {
                  [
                    "1년 미만",
                    "1~3년 미만",
                    "3~5년 미만",
                    "5~10년 미만",
                    "10~20년 미만",
                    "20년 이상",
                  ][j]
                }
                <strong>{formatCount(n)}곳</strong>
              </div>
            ))}
          </div>
        ))}
      </details>
      <small>인허가 CSV 기준 · 폐업 점포의 업력은 신규 점포의 폐업 확률이 아닙니다.</small>
    </>
  );
}
