import { useState } from "react";
import { formatCount, formatDelta } from "../../../../lib/format";
import { industryStats } from "../chapterData";
import type { ReadyReport } from "../reportModel";
import s from "../Report.module.css";

export default function Industry({
  model,
  onSelect,
}: {
  model: ReadyReport;
  onSelect: (id: string) => void;
}) {
  const [all, setAll] = useState(false);
  const { rows, strongest, maxChange } = industryStats(model);
  const base = model.comparison.base;
  const visible = rows.filter((r, i) => all || i < 5 || r.id === model.filter.id);
  const total = rows.reduce((n, r) => n + r.active, 0);
  return (
    <>
      {strongest && base ? (
        <>
          <h2>
            {strongest.name} 비중이 {base.name}의 <em>{strongest.ratio!.toFixed(1)}배</em>입니다
          </h2>
          <p>
            {formatCount(strongest.active)}곳 · 이 지역 {strongest.share.toFixed(1)}% · {base.name}{" "}
            {strongest.reference!.toFixed(1)}%
          </p>
        </>
      ) : total ? (
        <h2>
          가장 많은 업종은 <em>{rows[0].name}</em>입니다
        </h2>
      ) : (
        <p>영업 중인 점포가 없습니다.</p>
      )}
      <h4>전체 업종 구성 · 직전 12개월 순증감</h4>
      <p>업종을 펼치면 세부 수치와 필터를 확인할 수 있습니다.</p>
      <div className={s.columns}>
        <span>업종</span>
        <span>영업</span>
        <span>비중</span>
        <span>순증감</span>
      </div>
      {visible.map((r) => (
        <details key={r.id} className={s.group}>
          <summary className={s.areaRow}>
            <span className={model.filter.id === r.id ? s.selected : undefined}>{r.name}</span>
            <span>{formatCount(r.active)}</span>
            <span>{total ? r.share.toFixed(1) + "%" : "—"}</span>
            <span className={r.net12m > 0 ? s.plus : r.net12m < 0 ? s.minus : undefined}>
              {formatDelta(r.net12m)}
            </span>
            <span className={s.diverge} aria-hidden="true">
              <span
                style={{
                  width: (Math.abs(r.net12m) / maxChange) * 50 + "%",
                  ...(r.net12m < 0
                    ? { right: "50%", background: "var(--close)" }
                    : { left: "50%" }),
                }}
              />
            </span>
          </summary>
          <div className={s.detail}>
            <p>
              개업 {formatCount(r.open12m)}건 · 폐업 {formatCount(r.close12m)}건<br />
              평균 업력 {r.avgTenureYears === null ? "—" : r.avgTenureYears.toFixed(1) + "년"}
              <br />
              3년 생존율 {r.survival3 === null ? "—" : r.survival3.toFixed(1) + "%"} · 표본{" "}
              {formatCount(r.c3)}곳
              {r.reference !== null && (
                <>
                  <br />
                  {base?.name} 비중 {r.reference.toFixed(1)}%
                  {r.ratio !== null && ` · 특화도 ${r.ratio.toFixed(2)}배`}
                </>
              )}
            </p>
            <button
              className={s.more}
              onClick={() => onSelect(model.filter.id === r.id ? "" : r.id)}
            >
              {model.filter.id === r.id
                ? "전체 업종으로 돌아가기"
                : r.name + "만 지도와 리포트에 적용"}
            </button>
          </div>
        </details>
      ))}
      {(all || visible.length < rows.length) && (
        <button className={s.more} aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? "접기" : `나머지 ${rows.length - visible.length}개 업종 보기`}
        </button>
      )}
    </>
  );
}
