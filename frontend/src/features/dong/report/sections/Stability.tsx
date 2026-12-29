import { formatCount } from "../../../../lib/format";
import { survivalRows } from "../chapterData";
import type { ReadyReport } from "../reportModel";
import s from "../Report.module.css";

export default function Stability({ model }: { model: ReadyReport }) {
  const { summary } = model.report;
  const base = model.comparison.base;
  const rows = survivalRows(summary, base?.summary);
  const tenure = summary.avgTenureYears;
  return (
    <>
      {tenure !== null ? (
        <>
          <h2>
            영업 중인 점포의 평균 업력은 <em>{tenure.toFixed(1)}년</em>입니다
          </h2>
          <p>
            업력 확인 {formatCount(summary.tenureCount)}곳
            {base &&
              base.summary.avgTenureYears !== null &&
              ` · ${base.name} 평균 ${base.summary.avgTenureYears.toFixed(1)}년`}
          </p>
        </>
      ) : (
        <p>업력을 확인할 수 있는 점포가 없습니다.</p>
      )}
      <h4>개업 후 생존율</h4>
      <p>
        기간마다 관찰 가능한 개업 집단이 다릅니다. 표본 {model.thresholds.cohort}곳 미만은 비율을
        표시하지 않습니다.
      </p>
      {rows.map((r) => (
        <div key={r.year} className={s.cohort}>
          <div className={s.legend}>
            <strong>{r.year}년 생존율</strong>
            <span>
              {r.value === null ? (r.count ? "표본 부족" : "자료 없음") : r.value.toFixed(1) + "%"}
            </span>
          </div>
          <div className={s.track} aria-hidden="true">
            {r.value !== null && <span style={{ width: r.value + "%" }} />}
            {r.reference !== null && <b style={{ left: r.reference + "%" }} />}
          </div>
          <div className={s.legend}>
            <span>
              {formatCount(r.count)}곳 중 {formatCount(r.survivors)}곳
            </span>
            {base && (
              <span>
                {base.name} {r.reference === null ? "—" : r.reference.toFixed(1) + "%"}
              </span>
            )}
          </div>
        </div>
      ))}
    </>
  );
}
