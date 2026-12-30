import { useState } from "react";
import { formatCount, formatDelta } from "../../../../lib/format";
import { childStats } from "../chapterData";
import type { ReadyReport } from "../reportModel";
import s from "../Report.module.css";

export default function Children({
  model,
  onPick,
}: {
  model: ReadyReport;
  onPick?: (code: string) => void;
}) {
  const [all, setAll] = useState(false);
  const { rows, top, concentration, up, down, flat } = childStats(model);
  return (
    <>
      {concentration !== null && (
        <>
          <h2>
            상위 3곳에 영업 점포의 <em>{concentration.toFixed(1)}%</em>가 모여 있습니다
          </h2>
          <p>
            {rows
              .slice(0, 3)
              .map((r) => r.name)
              .join(" · ")}
            의 영업 점포는 모두 {formatCount(top)}곳입니다.
          </p>
          <div className={s.stack} aria-hidden="true">
            {rows.slice(0, 3).map((r, i) => (
              <span key={r.code} style={{ width: r.share + "%", opacity: 1 - i * 0.28 }} />
            ))}
          </div>
        </>
      )}
      <div className={s.columns}>
        <span>지역</span>
        <span>영업</span>
        <span>비중</span>
        <span>순증감</span>
      </div>
      {rows.slice(0, all ? undefined : 5).map((r) => (
        <button key={r.code} className={s.areaRow} onClick={() => onPick?.(r.code)}>
          <span>{r.name}</span>
          <span>{formatCount(r.active)}</span>
          <span>{r.share === null ? "—" : r.share.toFixed(1) + "%"}</span>
          <span className={r.net > 0 ? s.plus : r.net < 0 ? s.minus : undefined}>
            {formatDelta(r.net)}
          </span>
        </button>
      ))}
      {rows.length > 5 && (
        <button className={s.more} aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? "접기" : `나머지 ${rows.length - 5}곳 보기`}
        </button>
      )}
      <h4>직전 12개월 · 하위 지역 {rows.length}곳</h4>
      <div className={s.stack} aria-hidden="true">
        <span style={{ width: (up / rows.length) * 100 + "%", background: "var(--open)" }} />
        <span style={{ width: (down / rows.length) * 100 + "%", background: "var(--close)" }} />
      </div>
      <div className={s.legend}>
        <span className={s.plus}>증가 {up}</span>
        <span className={s.minus}>감소 {down}</span>
        <span>변동 없음 {flat}</span>
      </div>
    </>
  );
}
