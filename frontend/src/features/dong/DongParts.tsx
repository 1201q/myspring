// 동별 증감 in the three places (design system: InfoDock, MapCard, RankPanel): the legend in the
// dock, one dong in the map card, and the 순증 list in the rank panel.
import { Map as MapIcon } from "lucide-react";
import dockStyles from "../../ui/DockContent.module.css";
import cardStyles from "../../ui/MapCard.module.css";
import MapCard from "../../ui/MapCard";
import type { CardPoint } from "../../ui/MapCard";
import { StatHead, When } from "../../ui/StatParts";
import statParts from "../../ui/StatParts.module.css";
import { HistLegend, MiniBars, SplitBar } from "../../ui/parts";
import { RankFoot, RankHint, RankRows, RankScope } from "../../ui/RankList";
import { formatCount, formatDelta } from "../../lib/format";
import { dongDistrict } from "./dongStatistics";
import type { DongDetail, DongResult } from "./dongStatistics";

const DONG_RAMP = ["neg-3", "neg-2", "neg-1", "even", "pos-1", "pos-2", "pos-3"].map(
  (step) => `var(--dong-${step})`,
);

export type DongRow = { code: string; name: string; fullName: string; open: number; close: number };

/** Dock: what is painted, when, the 7 classes with how many dongs in each, and the basis. */
export function DongLegend({
  period,
  classes,
  empty,
  hover,
  total,
  result,
  loading,
  error,
  retry,
}: {
  period: string;
  /** Dongs per class 0–6. */
  classes: number[];
  /** Dongs with no records. */
  empty: number;
  /** Class of the dong under the map card. */
  hover: number | null;
  total: number;
  result: DongResult | null;
  loading: string;
  error: string;
  retry: () => void;
}) {
  return (
    <div className={statParts.stack}>
      <StatHead title="동별 증감" when={<When label="재생" value={period} linked />} />
      {result ? (
        <HistLegend
          label="동별 증감"
          colors={DONG_RAMP}
          counts={classes}
          hover={hover}
          at={["폐업 우세", "", "", "같음", "", "", "개업 우세"]}
          cap={[
            <>
              <b className="dn-num">{formatCount(total)}</b>개 동
            </>,
            "칸 높이 = 동 수",
          ]}
          foot={
            <>
              <span>
                <i className="dn-sw-empty" aria-hidden="true" />
                기간 내 기록 없음 <b className="dn-num">{formatCount(empty)}</b>
              </span>
            </>
          }
        />
      ) : (
        !error && (
          <p className={dockStyles["dock-hint"]} role="status">
            {loading}
          </p>
        )
      )}
      {error && (
        <div className={dockStyles["dock-error"]} role="alert">
          {error}
          <button type="button" onClick={retry}>
            다시 시도
          </button>
        </div>
      )}
      <details className={statParts.details}>
        <summary>집계 기준</summary>
        <p>
          개업 − 폐업. 차이가 클수록 진하게 칠합니다. 동을 가리키면 수치, 누르면 12개월 흐름까지
          봅니다.
        </p>
        <p>2026.10.01 행정동 경계 기준 · 읍·면 포함 · 과거 경계 복원 아님</p>
        <p>경계: SGIS · 가공: vuski/admdongkor (CC BY 4.0) · 단순화 경계로 경계 부근 오차 가능</p>
        {result && (
          <p className="dn-num">
            이 기간 동 미배정: 개업 {formatCount(result.unassigned.open)}건 · 폐업{" "}
            {formatCount(result.unassigned.close)}건
          </p>
        )}
      </details>
    </div>
  );
}

/** Map card for one dong. Hover: 순증, rank in the district, split bar, 12 months. Pinned: + categories. */
export function DongCard({
  row,
  period,
  rank,
  detail,
  categoryName,
  point,
  pinned,
  onClose,
  onOnly,
}: {
  row: DongRow;
  period: string;
  rank: { at: number; of: number } | null;
  detail: DongDetail | null;
  categoryName: (code: number) => string;
  point: CardPoint;
  pinned: boolean;
  onClose: () => void;
  /** Pinned only: filter to this dong's top category. */
  onOnly?: (code: number) => void;
}) {
  const net = row.open - row.close;
  // Only categories that opened here in the period; a dong with only closures shows none.
  const top = detail?.categories.filter((c) => c.open > 0).slice(0, 3) ?? [];
  const topMax = Math.max(1, ...top.map((c) => c.open));
  return (
    <MapCard
      icon={MapIcon}
      layer={`동별 증감 · ${period}`}
      title={row.name}
      sub={dongDistrict(row.fullName)}
      point={point}
      pinned={pinned}
      onClose={onClose}
    >
      <div className={cardStyles.row}>
        <div className="dn-big">
          <b className={`dn-num ${net > 0 ? "is-up" : net < 0 ? "is-down" : ""}`}>
            {formatDelta(net)}
          </b>
          <small>순증</small>
        </div>
        {rank && (
          <span className={`dn-tag dn-num ${net > 0 ? "is-up" : net < 0 ? "is-down" : "is-flat"}`}>
            구 안 {rank.at}위 / {rank.of}
          </span>
        )}
      </div>
      {row.open + row.close === 0 ? (
        <p className={cardStyles.note}>이 기간에는 개업·폐업 기록이 없습니다.</p>
      ) : (
        <SplitBar open={row.open} close={row.close} />
      )}
      {detail && (
        <div>
          {pinned && (
            <p className="dn-sechead" style={{ marginBottom: 6 }}>
              12개월 흐름
              <small>개업 위 · 폐업 아래</small>
            </p>
          )}
          <MiniBars data={detail.months} height={pinned ? 40 : 28} />
          {pinned && (
            <div className="dn-mini-at dn-num">
              <span>12개월 전</span>
              <span>이번 달</span>
            </div>
          )}
        </div>
      )}
      {pinned && top.length > 0 && (
        <>
          <hr />
          <p className="dn-sechead">이 동에서 개업 많은 업종</p>
          <div className={`${cardStyles.top3} dn-num`}>
            {top.map((c) => (
              <div key={c.code}>
                <span>{categoryName(c.code)}</span>
                <b>{formatCount(c.open)}</b>
                <i style={{ width: `${(c.open / topMax) * 100}%` }} />
              </div>
            ))}
          </div>
          {onOnly && (
            <button
              type="button"
              className="dn-btn is-sm"
              style={{ justifySelf: "start" }}
              onClick={() => onOnly(top[0].code)}
            >
              {categoryName(top[0].code)}만 보기
            </button>
          )}
        </>
      )}
    </MapCard>
  );
}

/** Rank tab: dongs by 순증, with a diverging bar (centre = 0). */
export function DongRank({
  rows,
  period,
  selected,
  onPick,
  ready,
}: {
  rows: DongRow[];
  period: string;
  selected: string | null;
  onPick: (row: DongRow) => void;
  ready: boolean;
}) {
  const scale = Math.max(1, ...rows.map((r) => Math.abs(r.open - r.close)));
  return (
    <>
      <RankScope>
        <b>순증 큰 순</b> · 개업 − 폐업 · {period}
      </RankScope>
      {!ready ? (
        <RankHint>행정동 경계와 동별 집계를 준비하는 중…</RankHint>
      ) : (
        <RankRows label="순증 큰 동 · 누르면 그 동으로">
          {rows.map((row, index) => {
            const net = row.open - row.close;
            const w = (Math.abs(net) / scale) * 50;
            return (
              <li key={row.code}>
                <button
                  type="button"
                  className="dn-item"
                  data-rank-row
                  aria-current={row.code === selected ? "true" : undefined}
                  aria-label={`${index + 1}위 ${row.fullName}, 순증 ${formatDelta(net)}, 개업 ${formatCount(row.open)} 폐업 ${formatCount(row.close)}`}
                  onClick={() => onPick(row)}
                >
                  <span className="no dn-num">{index + 1}</span>
                  <span className="nm">
                    {row.name}
                    <small>{dongDistrict(row.fullName)}</small>
                  </span>
                  <span
                    className="v dn-num"
                    style={{
                      color: net > 0 ? "var(--open-ink)" : net < 0 ? "var(--close-ink)" : undefined,
                    }}
                  >
                    {formatDelta(net)}
                  </span>
                  <span className="bar is-div" aria-hidden="true">
                    <i
                      style={{
                        left: `${net >= 0 ? 50 : 50 - w}%`,
                        width: `${w}%`,
                        background: net >= 0 ? "var(--open)" : "var(--close)",
                      }}
                    />
                  </span>
                </button>
              </li>
            );
          })}
        </RankRows>
      )}
      <RankFoot>
        <span>가운데 선 = 0 · 오른쪽이 개업 우세</span>
        <span className="end" style={{ marginLeft: "auto" }}>
          누르면 그 동으로
        </span>
      </RankFoot>
    </>
  );
}
