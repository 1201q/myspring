// Rank tab 업종: totals for the filter, then every category by openings (design system: RankPanel).
import { Store } from "lucide-react";
import { RankFoot, RankRows, RankScope, RankStats } from "../../ui/RankList";
import { EmptyState } from "../../ui/States";
import { displayCategoryById } from "../../data/displayCategories";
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
  unit = 1,
  onExpandUnit,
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
  unit?: number;
  onExpandUnit?: () => void;
  note?: string;
}) {
  const scale = Math.max(1, ...rows.map((r) => Math.max(r.open, r.close)));
  const selectedName =
    rows.find((r) => r.id === category)?.name ?? (category ? displayCategoryById(category)?.name : null);
  const isEmpty = opens === 0 && closes === 0;
  return (
    <>
      <RankScope>
        <b>
          {regionName} {selectedName ? `· ${selectedName}` : "전체"}
        </b>{" "}
        · {period}
      </RankScope>
      {isEmpty ? (
        <EmptyState
          icon={Store}
          title={
            selectedName
              ? `이 기간엔 ‘${selectedName}’ 기록이 없습니다`
              : "이 기간엔 개업·폐업 기록이 없습니다"
          }
          description={
            selectedName
              ? "전체 업종으로 보거나 재생 기간을 넓혀 보세요."
              : "재생 단위를 넓히거나 다른 기간으로 이동해 보세요."
          }
          actionLabel={
            selectedName
              ? "전체 업종 보기"
              : unit !== 12 && onExpandUnit
                ? "12개월로 보기"
                : undefined
          }
          onAction={selectedName ? () => onCategoryChange("") : onExpandUnit}
        />
      ) : (
        <>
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
                    <span className="dn-open-ink">{formatCount(row.open)}</span>
                    <em className="dn-close-ink" style={{ opacity: 0.85 }}>
                      / {formatCount(row.close)}
                    </em>
                  </span>
                  <span className="bar is-pair" aria-hidden="true">
                    <i className="o" style={{ width: `${(row.open / scale) * 100}%` }} />
                    <i className="c" style={{ width: `${(row.close / scale) * 100}%` }} />
                  </span>
                </button>
              </li>
            ))}
          </RankRows>
        </>
      )}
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
          {cumulative ? "누적" : "선택 기간"} 업태 재분류 기준 · 기타 일반·휴게음식점은 순위에서
          제외(전체 합계 포함). 원천 인허가 종류별 공식 건수와 다를 수 있습니다.
          {note && ` ${note}`}
        </span>
      </RankFoot>
    </>
  );
}
