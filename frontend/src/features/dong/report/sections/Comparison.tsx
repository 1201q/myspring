import type { ReadyReport } from "../reportModel";
import type { ReportContext } from "../useReportContext";
import { metricsOrder, type Benchmarks, type Metric } from "../benchmarks";
import { metricLabels } from "../insights";
import s from "../Community.module.css";

function display(metric: Metric, v: number | null) {
  return v === null ? "—" : v.toFixed(1) + metricLabels[metric][3];
}
export default function Comparison({
  context,
  model,
  onPick,
}: {
  context: ReportContext;
  model: ReadyReport;
  onPick?: (code: string) => void;
}) {
  const { base } = model.comparison;
  const metric = model.insight.metric ?? "turnover";
  const table = (peer: Benchmarks["peers"][number]) => (
    <div className={s.table}>
      <div>
        <span>지표</span>
        <strong>{model.report.name}</strong>
        <strong>{peer.name}</strong>
      </div>
      {metricsOrder.map((m) => (
        <div key={m}>
          <span>{metricLabels[m][0]}</span>
          <strong>{display(m, model.snapshot.comparable[m])}</strong>
          <span>{display(m, peer.values[m])}</span>
        </div>
      ))}
    </div>
  );
  const item = (peer: Benchmarks["peers"][number]) => (
    <details key={peer.code} className={s.fold}>
      <summary>
        {peer.name} · {display(metric, peer.values[metric])}
      </summary>
      {table(peer)}
      {onPick && (
        <button className={s.link} onClick={() => onPick(peer.code)}>
          {peer.name} 리포트 보기 ↗
        </button>
      )}
    </details>
  );
  return (
    <>
      {base && (
        <>
          <h4>{base.name} 전체와 비교</h4>
          {table(base)}
        </>
      )}
      <h4>상권 지표가 닮은 지역</h4>
      <p>
        같은 단계에서 다섯 지표를 모두 비교할 수 있는 지역끼리 순위 차이의 합이 작은 순서입니다.
      </p>
      {context.similar.length ? (
        <>
          <small>{metricLabels[metric][0]} 기준값 표시 · 펼쳐서 비교</small>
          {context.similar.map(item)}
        </>
      ) : (
        <p>비교 가능한 표본이 부족합니다.</p>
      )}
      {(model.level !== "region" || context.adjacent.length > 0) && (
        <>
          <h4>경계를 맞댄 지역</h4>
          <small>같은 비교 범위 · {metricLabels[metric][0]}</small>
          {context.adjacent.length ? (
            context.adjacent.map(item)
          ) : (
            <p>확인된 인접 지역이 없습니다.</p>
          )}
        </>
      )}
    </>
  );
}
