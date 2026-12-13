// Rank tab 업종: totals for the filter, then every category by openings (design system: RankPanel).
import { RankFoot, RankRows, RankScope, RankStats } from "../../ui/RankList";
import { formatCount } from "../../lib/format";

export type BizRow = { id: string; code: number; name: string; open: number; close: number };

export default function BizRank({
  regionName,
  period,
  opens,
  closes,
  rows,
  category,
  onCategoryChange,
  cumulative,
  note,
}: {
  regionName: string;
  period: string;
  /** 현재 필터의 합계(모든 업종 또는 고른 업종). */
  opens: number;
  closes: number;
  /** 개업 많은 순으로 정렬한 모든 업종. */
  rows: BizRow[];
  category: string;
  onCategoryChange: (id: string) => void;
  cumulative: boolean;
  note?: string;
}) {
  const scale = Math.max(1, ...rows.map((r) => Math.max(r.open, r.close)));
  const selected = rows.find((r) => r.id === category);
  return (
    <>
      <RankScope>
        <b>
          {regionName} {selected ? `· ${selected.name}` : "전체"}
        </b>{" "}
        · {period}
      </RankScope>
      <RankStats opens={opens} closes={closes} />
      <RankRows label="업종 순위 · 누르면 그 업종만 표시">
        {rows.map((row, index) => (
          <li key={row.code}>
            <button
              type="button"
              className="dn-item"
              data-rank-row
              aria-current={row.id === category ? "true" : undefined}
              aria-label={`${index + 1}위 ${row.name}, 개업 ${formatCount(row.open)} 폐업 ${formatCount(row.close)}${row.id === category ? ", 선택됨 · 누르면 전체 업종" : ""}`}
              onClick={() => onCategoryChange(row.id === category ? "" : row.id)}
            >
              <span className="no dn-num">{index + 1}</span>
              <span className="nm">{row.name}</span>
              <span className="v dn-num">
                {formatCount(row.open)} <em>/ {formatCount(row.close)}</em>
              </span>
              <span className="bar is-pair" aria-hidden="true">
                <i className="o" style={{ width: `${(row.open / scale) * 100}%` }} />
                <i className="c" style={{ width: `${(row.close / scale) * 100}%` }} />
              </span>
            </button>
          </li>
        ))}
      </RankRows>
      <RankFoot>
        <span>
          <i className="dn-mark-open" aria-hidden="true" />
          개업
        </span>
        <span>
          <i className="dn-mark-close" aria-hidden="true" />
          폐업
        </span>
        <span style={{ marginLeft: "auto" }}>행을 누르면 업종 필터</span>
        <span style={{ flexBasis: "100%" }}>
          {cumulative ? "해당 월까지 누적한" : "선택 기간의"} 신고 건수 · 지금 영업 중인 사업장 수와
          다를 수 있습니다.{note && ` ${note}`}
        </span>
      </RankFoot>
    </>
  );
}
