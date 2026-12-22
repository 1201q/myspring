// 동별 분석 in the three places (design system: InfoDock, MapCard, RankPanel): the legend in the
// dock, one dong in the map card, and the ranked list in the rank panel.
import { createPortal } from "react-dom";
import { FileBarChart2, Map as MapIcon } from "lucide-react";
import dockStyles from "../../ui/DockContent.module.css";
import cardStyles from "../../ui/MapCard.module.css";
import MapCard from "../../ui/MapCard";
import type { CardPoint } from "../../ui/MapCard";
import { ClassLegend, Note, Source, StatHead, When } from "../../ui/StatParts";
import statParts from "../../ui/StatParts.module.css";
import { HistLegend, MiniBars, SplitBar, Strip } from "../../ui/parts";
import { RankFoot, RankRows, RankScope } from "../../ui/RankList";
import { EmptyState, LegendSkeleton, RankSkeleton } from "../../ui/States";
import { formatCount, formatDate, formatDelta } from "../../lib/format";
import { rgb } from "../../lib/theme";
import type { MapPalette } from "../../lib/theme";
import { formatMonth } from "../playback/playbackSeries";
import { dongDistrict } from "./dongStatistics";
import type { DongDetail, DongResult } from "./dongStatistics";
import {
  DONG_METRICS,
  MIN_DENSITY_POPULATION,
  MIN_SURVIVAL_COHORT,
  MIN_TURNOVER_ACTIVE,
  dongLedgerBreaks,
  formatLedgerMetric,
  storeDensityPer1000,
} from "./permitMetrics";
import type { DongLedgerSummary, DongMetric } from "./permitMetrics";

const DONG_RAMP = ["neg-3", "neg-2", "neg-1", "even", "pos-1", "pos-2", "pos-3"].map(
  (step) => `var(--dong-${step})`,
);

export type DongRow = {
  code: string;
  name: string;
  fullName: string;
  open: number;
  close: number;
  ledger: DongLedgerSummary | null;
  population: number | null;
  metricValue: number | null;
};

const METRIC_KEYS: DongMetric[] = [
  "net",
  "active",
  "density",
  "turnover",
  "survival1",
  "survival3",
  "survival5",
];

function formatBreak(metric: Exclude<DongMetric, "net">, value: number): string {
  if (metric === "active") {
    return value >= 10000
      ? `${(value / 10000).toFixed(1).replace(/\.0$/, "")}만`
      : formatCount(Math.round(value));
  }
  if (metric === "density") return value >= 100 ? formatCount(Math.round(value)) : value.toFixed(1);
  return Math.round(value).toString();
}

function formatSurvivalTriplet(ledger: DongLedgerSummary): string {
  const part = (rate: number | null, cohort: number) =>
    rate === null || cohort < MIN_SURVIVAL_COHORT ? "—" : `${rate.toFixed(0)}%`;
  return `${part(ledger.survival1, ledger.c1)} · ${part(ledger.survival3, ledger.c3)} · ${part(ledger.survival5, ledger.c5)}`;
}

/** Dock: metric selector, legend for the active dong metric, and truthful methodology notes. */
export function DongLegend({
  metric,
  onMetric,
  menuSlot,
  period,
  asOf,
  populationMonth,
  scopeLabel,
  classes,
  empty,
  hover,
  hoverReadout,
  total,
  matched,
  ledgerScale,
  ledgerLoaded,
  ledgerError,
  onRetryLedger,
  populationLoaded,
  populationError,
  onRetryPopulation,
  result,
  loading,
  error,
  retry,
  palette,
  subCategoryFallbackNote,
}: {
  metric: DongMetric;
  onMetric: (metric: DongMetric) => void;
  menuSlot?: HTMLElement | null;
  period: string;
  asOf: string | null;
  populationMonth: string | null;
  scopeLabel: string;
  /** Dongs per class 0–6 (used when metric === "net"). */
  classes: number[];
  /** Dongs with no records. */
  empty: number;
  /** Active class of the dong under the map card. */
  hover: number | null;
  hoverReadout?: string | null;
  total: number;
  matched: number;
  ledgerScale: number;
  ledgerLoaded: boolean;
  ledgerError: string;
  onRetryLedger: () => void;
  populationLoaded: boolean;
  populationError: string;
  onRetryPopulation: () => void;
  result: DongResult | null;
  loading: string;
  error: string;
  retry: () => void;
  palette: MapPalette;
  subCategoryFallbackNote?: string;
}) {
  const isNet = metric === "net";
  const asOfText = formatDate(asOf) ?? "기준일 조회 중";
  const needsPop = metric === "density";
  const statError = isNet ? error : ledgerError || (needsPop ? populationError : "");
  const retryStat = isNet ? retry : ledgerError ? onRetryLedger : onRetryPopulation;
  const statReady = isNet ? !!result : ledgerLoaded && (!needsPop || populationLoaded);

  const details = (
    <>
      <p>개폐업·인허가 원장은 행정안전부 LOCALDATA 기준입니다.</p>
      <p>
        <b>개폐업 순증</b>: 선택 재생 기간의 개업 − 폐업. 차이가 클수록 진하게 칠합니다.
      </p>
      <p>
        <b>영업 점포 수</b>: 원장 기준일({asOfText}) 현재 영업상태가 &lsquo;영업/정상&rsquo;이고
        폐업 기록이 없는 점포 수(1990년 이전 인허가 포함).
      </p>
      <p>
        <b>인구 1,000명당 점포</b>: 영업 점포 수 ÷ 주민등록 인구 × 1,000. 거주 인구가 적은
        업무·관광 상권은 높게 나타날 수 있어 거주인구 {formatCount(MIN_DENSITY_POPULATION)}명 미만
        동은 지도 음영·순위에서 제외합니다.
      </p>
      <p>
        <b>연간 회전율</b>: 기준일 직전 12개월 (개업 + 폐업) ÷ 영업 점포 수 × 100. 소표본 왜곡을
        줄이기 위해 영업 점포 {MIN_TURNOVER_ACTIVE}개 미만 동은 지도 음영·순위에서 제외합니다.
      </p>
      <p>
        <b>1·3·5년 생존율</b>: 기준일 기준 최소 1·3·5년이 경과한 최근 5년 개업 코호트 중 해당
        기간을 채우고 살아남은 비율(우측 중도절단 반영, 폐업일 미상 제외, 코호트{" "}
        {MIN_SURVIVAL_COHORT}개 미만 동은 음영·순위 제외). 인허가 특성상 영업자 지위승계는 계속
        영업으로 집계됩니다.
      </p>
      <p>
        <b>업종 분류</b>: 원천 인허가 업태명을 소비자 기준으로 재분류한 표시 그룹(예: 카페·디저트
        = 휴게 커피숍·과자점·아이스크림·다방 + 일반 까페 + 제과점영업)이며, 원천 인허가 종류별
        공식 건수와 다릅니다.
      </p>
      <p>
        <b>정제 규칙</b>: 당일 폐업(0일, 서류 정정·취소) 및 1~45일 단기 폐업·&lsquo;한시적&rsquo;
        표기(축제·행사 부스)는 영업 점포·회전율·생존율 집계에서 제외합니다. 휴게음식점 내 주요
        편의점 브랜드(GS25·CU·세븐일레븐·이마트24 등)는 원천 업태가 달라도 &lsquo;편의점&rsquo;
        세부 업태로 보정하고 상세 카드에 원천 신고 업태를 함께 표기합니다.
      </p>
      <p>2026.10.01 행정동 경계 기준 · 읍·면 포함 · 과거 경계 복원 아님</p>
      <p>경계: SGIS · 가공: vuski/admdongkor (CC BY 4.0) · 단순화 경계로 경계 부근 오차 가능</p>
      {isNet && result && (
        <p className="dn-num">
          이 기간 동 미배정: 개업 {formatCount(result.unassigned.open)}건 · 폐업{" "}
          {formatCount(result.unassigned.close)}건
        </p>
      )}
      <Source label="행정안전부 LOCALDATA" href="https://www.localdata.go.kr/" />
    </>
  );

  return (
    <>
      {menuSlot &&
        createPortal(
          <>
            <span className="lb">동별 표시 지표</span>
            <div className="dn-pchips" role="group" aria-label="동별 표시 지표">
              {METRIC_KEYS.map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={metric === value}
                  onClick={() => onMetric(value)}
                >
                  {DONG_METRICS[value].shortLabel}
                </button>
              ))}
            </div>
          </>,
          menuSlot,
        )}
      <div className={statParts.stack}>
        <StatHead
          title={`동별 · ${DONG_METRICS[metric].shortLabel}`}
          when={
            isNet ? (
              <When label="재생" value={period} linked />
            ) : (
              <When label="원장" value={asOfText} />
            )
          }
          details={details}
        />

        {statError ? (
          <div className={dockStyles["dock-error"]} role="alert">
            {statError}
            <button type="button" onClick={retryStat}>
              다시 시도
            </button>
          </div>
        ) : !statReady ? (
          <LegendSkeleton
            label={
              isNet
                ? loading
                : needsPop && !populationLoaded
                  ? "행정동 원장 지표와 주민등록 인구를 불러오는 중…"
                  : "행정동 인허가 원장 지표를 불러오는 중…"
            }
          />
        ) : isNet ? (
          <HistLegend
            label="동별 개폐업 순증"
            colors={DONG_RAMP}
            counts={classes}
            hover={hover}
            at={["폐업 우세", "", "", "같음", "", "", "개업 우세"]}
            foot={
              <>
                <span>
                  <i className="dn-sw-empty" aria-hidden="true" />
                  기록 없음 <b className="dn-num">{formatCount(empty)}</b>
                </span>
                {hoverReadout && <span className="dn-num">{hoverReadout}</span>}
              </>
            }
          />
        ) : (
          <>
            {matched > 0 ? (
              <ClassLegend
                label={DONG_METRICS[metric].label}
                colors={palette.stat.map(rgb)}
                activeIndex={hover !== null && hover >= 0 ? hover : undefined}
                breaks={dongLedgerBreaks(ledgerScale).map((v) => formatBreak(metric, v))}
                unit={DONG_METRICS[metric].unit}
                rightLabel={hoverReadout ?? undefined}
                empty={
                  metric === "active"
                    ? "기록 없음"
                    : metric === "density"
                      ? `인구 ${formatCount(MIN_DENSITY_POPULATION)} 미만`
                      : `표본 ${MIN_SURVIVAL_COHORT} 미만`
                }
              />
            ) : (
              <p className={statParts["empty-hint"]}>
                표본 기준을 충족하는 행정동이 없습니다.
              </p>
            )}
            <Note>
              {formatCount(total)}개 동 중 {formatCount(matched)}곳 · {scopeLabel}
              {metric === "density" && populationMonth ? ` · 인구 ${populationMonth}` : ""}
            </Note>
          </>
        )}

        {isNet && subCategoryFallbackNote && <Note>{subCategoryFallbackNote}</Note>}
      </div>
    </>
  );
}

/** Map card for one dong. Shows selected metric prominently plus full ledger & flow breakdown. */
export function DongCard({
  row,
  metric,
  asOf,
  scopeLabel,
  ledgerScale,
  statColors,
  currentMonth,
  period,
  rank,
  rankScope,
  detail,
  point,
  pinned,
  onOpenReport,
  onClose,
}: {
  row: DongRow;
  metric: DongMetric;
  asOf: string | null;
  scopeLabel: string;
  ledgerScale: number;
  statColors: string[];
  currentMonth: number;
  period: string;
  rank: { at: number; of: number } | null;
  rankScope: string;
  detail: DongDetail | null;
  point: CardPoint;
  pinned: boolean;
  onOpenReport?: () => void;
  onClose: () => void;
}) {
  const net = row.open - row.close;
  const ledger = row.ledger;
  const rawDensity = ledger ? storeDensityPer1000(ledger.active, row.population) : null;
  const asOfText = formatDate(asOf) ?? "";
  const isNet = metric === "net";

  const stripAt =
    !isNet && row.metricValue !== null
      ? Math.min(1, Math.max(0, row.metricValue) / Math.max(1, ledgerScale)) * 100
      : null;

  const sampleNote = (() => {
    if (isNet || !ledger || row.metricValue !== null) return null;
    if (metric === "density" && row.population !== null && row.population < MIN_DENSITY_POPULATION)
      return `거주인구 ${formatCount(row.population)}명`;
    if (metric === "turnover" && ledger.active > 0 && ledger.active < MIN_TURNOVER_ACTIVE)
      return `영업 ${formatCount(ledger.active)}개 (표본 적음)`;
    if (metric === "survival1" && ledger.c1 > 0 && ledger.c1 < MIN_SURVIVAL_COHORT)
      return `코호트 ${formatCount(ledger.c1)}개 (표본 적음)`;
    if (metric === "survival3" && ledger.c3 > 0 && ledger.c3 < MIN_SURVIVAL_COHORT)
      return `코호트 ${formatCount(ledger.c3)}개 (표본 적음)`;
    if (metric === "survival5" && ledger.c5 > 0 && ledger.c5 < MIN_SURVIVAL_COHORT)
      return `코호트 ${formatCount(ledger.c5)}개 (표본 적음)`;
    return null;
  })();

  return (
    <MapCard
      icon={MapIcon}
      layer={
        isNet
          ? `동별 순증 · ${period}`
          : `${DONG_METRICS[metric].shortLabel}${asOfText ? ` · ${asOfText}` : ""}`
      }
      title={row.name}
      sub={dongDistrict(row.fullName)}
      point={point}
      pinned={pinned}
      onClose={onClose}
    >
      {isNet ? (
        <>
          <div className={cardStyles.row}>
            <div className="dn-big">
              <b className={`dn-num ${net > 0 ? "is-up" : net < 0 ? "is-down" : ""}`}>
                {formatDelta(net)}
              </b>
              <small>순증</small>
            </div>
            {rank && (
              <span
                className={`dn-tag dn-num ${net > 0 ? "is-up" : net < 0 ? "is-down" : "is-flat"}`}
              >
                {rankScope} {rank.at}위 / {rank.of}
              </span>
            )}
          </div>
          {row.open + row.close === 0 ? (
            <p className={cardStyles.note}>이 기간에는 개업·폐업 기록이 없습니다.</p>
          ) : (
            <SplitBar open={row.open} close={row.close} />
          )}
        </>
      ) : (
        <>
          <div className={cardStyles.row}>
            <div className="dn-big">
              <b className="dn-num">
                {row.metricValue !== null
                  ? formatLedgerMetric(metric, row.metricValue)
                  : sampleNote
                    ? "표본 적음"
                    : "자료 없음"}
              </b>
              {metric === "density" && row.metricValue !== null && <small>/ 천명</small>}
            </div>
            {rank && (
              <span className="dn-tag is-flat dn-num">
                {rankScope} {rank.at}위 / {rank.of}
              </span>
            )}
          </div>
          <Strip colors={statColors} at={stripAt} />
          {sampleNote && <p className={cardStyles.note}>{sampleNote} · 지도 음영 제외</p>}
        </>
      )}

      {ledger && (
        <>
          <hr />
          <dl className="dn-kv dn-num">
            {metric !== "active" && (
              <>
                <dt>영업 점포 (폐업 없음)</dt>
                <dd>{formatCount(ledger.active)}개</dd>
              </>
            )}
            {metric !== "density" && row.population !== null && (
              <>
                <dt>인구 천명당 점포</dt>
                <dd>
                  {rawDensity === null ? (
                    <span className="na">인구 없음</span>
                  ) : row.population < MIN_DENSITY_POPULATION ? (
                    `${rawDensity.toFixed(1)}개 (인구 적음)`
                  ) : (
                    `${rawDensity.toFixed(1)}개`
                  )}
                </dd>
              </>
            )}
            <dt>최근 12개월 회전율</dt>
            <dd>
              {ledger.turnoverRate === null ? (
                <span className="na">자료 없음</span>
              ) : (
                `${ledger.turnoverRate.toFixed(1)}% (${ledger.openRate?.toFixed(1)} / ${ledger.closeRate?.toFixed(1)})`
              )}
            </dd>
            <dt>1 · 3 · 5년 생존율</dt>
            <dd>{formatSurvivalTriplet(ledger)}</dd>
            <dt>평균 업력</dt>
            <dd>
              {ledger.avgTenureYears === null ? (
                <span className="na">자료 없음</span>
              ) : (
                `${ledger.avgTenureYears.toFixed(1)}년`
              )}
            </dd>
          </dl>
          <p className={cardStyles.note}>
            원장 요약: {scopeLabel}
            {metric !== "net" &&
              ` · 최근 12개월 개업 ${formatCount(ledger.open12m)} / 폐업 ${formatCount(ledger.close12m)}`}
            {ledger.temp12m > 0 && ` · 한시·단기(≤45일) ${formatCount(ledger.temp12m)}건 제외`}
          </p>
        </>
      )}

      {!isNet && (
        <>
          <hr />
          {row.open + row.close === 0 ? (
            <p className={cardStyles.note}>선택 기간({period}) 개폐업 기록 없음</p>
          ) : (
            <SplitBar open={row.open} close={row.close} />
          )}
        </>
      )}

      {detail && (
        <div>
          <p className="dn-sechead" style={{ marginBottom: 6 }}>
            {detail.months.length}개월 흐름
            <small>개업 위 · 폐업 아래</small>
          </p>
          <MiniBars data={detail.months} height={40} />
          <div className="dn-mini-at dn-num">
            <span>{formatMonth(currentMonth - detail.months.length + 1)}</span>
            {detail.months.length > 1 && <span>{formatMonth(currentMonth)}</span>}
          </div>
        </div>
      )}
      {pinned && onOpenReport && (
        <button
          type="button"
          className="dn-btn"
          style={{ width: "100%" }}
          onClick={onOpenReport}
        >
          <FileBarChart2 size={14} aria-hidden="true" />
          동네 상권 리포트 보기
        </button>
      )}
    </MapCard>
  );
}

/** Rank tab: dongs ranked by the currently active dong metric. */
export function DongRank({
  rows,
  metric,
  includeTemporary,
  period,
  asOf,
  scopeLabel,
  selected,
  onPick,
  ready,
  barColor,
}: {
  rows: DongRow[];
  metric: DongMetric;
  includeTemporary: boolean;
  period: string;
  asOf: string | null;
  scopeLabel: string;
  selected: string | null;
  onPick: (row: DongRow) => void;
  ready: boolean;
  barColor: string;
}) {
  const isNet = metric === "net";
  const rankedRows = isNet ? rows : rows.filter((r) => r.metricValue !== null);
  const scale = isNet
    ? Math.max(1, ...rows.map((r) => Math.abs(r.open - r.close)))
    : metric === "survival1" || metric === "survival3" || metric === "survival5"
      ? 100
      : Math.max(1, ...rankedRows.map((r) => r.metricValue ?? 0));

  const scopeTitle =
    metric === "net"
      ? "순증 큰 순"
      : metric === "active"
        ? "영업 점포 많은 순"
        : metric === "density"
          ? "인구 천명당 점포 많은 순"
          : metric === "turnover"
            ? "연간 회전율 높은 순"
            : `${DONG_METRICS[metric].shortLabel} 높은 순`;

  return (
    <>
      <RankScope>
        <b>{scopeTitle}</b> ·{" "}
        {isNet
          ? `개업 − 폐업 · ${period}${includeTemporary ? " · 한시 포함" : " · 한시 제외"}`
          : `${scopeLabel} · ${formatDate(asOf) ?? ""}`}
      </RankScope>
      {!ready ? (
        <RankSkeleton />
      ) : !rankedRows.length ? (
        <EmptyState
          icon={MapIcon}
          title="표본 기준을 충족하는 행정동이 없습니다"
          description="재생 단위를 넓히거나 다른 동별 지표를 선택해 보세요."
        />
      ) : (
        <RankRows label={`${scopeTitle} · 누르면 그 동으로`}>
          {rankedRows.map((row, index) => {
            if (isNet) {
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
                        color:
                          net > 0
                            ? "var(--open-ink)"
                            : net < 0
                              ? "var(--close-ink)"
                              : undefined,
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
            }

            const val = row.metricValue ?? 0;
            const w = Math.min(100, (val / scale) * 100);
            const labelVal = formatLedgerMetric(metric, val);
            return (
              <li key={row.code}>
                <button
                  type="button"
                  className="dn-item"
                  data-rank-row
                  aria-current={row.code === selected ? "true" : undefined}
                  aria-label={`${index + 1}위 ${row.fullName}, ${DONG_METRICS[metric].shortLabel} ${labelVal}`}
                  onClick={() => onPick(row)}
                >
                  <span className="no dn-num">{index + 1}</span>
                  <span className="nm">
                    {row.name}
                    <small>{dongDistrict(row.fullName)}</small>
                  </span>
                  <span className="v dn-num">
                    {labelVal}
                    {metric !== "active" && row.ledger && (
                      <>
                        {" "}
                        <em>{formatCount(row.ledger.active)}개</em>
                      </>
                    )}
                  </span>
                  <span className="bar" aria-hidden="true">
                    <i style={{ width: `${w}%`, background: barColor }} />
                  </span>
                </button>
              </li>
            );
          })}
        </RankRows>
      )}
      <RankFoot>
        <span>
          {isNet
            ? "가운데 선 = 0 · 오른쪽이 개업 우세"
            : metric === "density"
              ? `거주인구 ${formatCount(MIN_DENSITY_POPULATION)}명 이상 동 기준`
              : metric === "turnover"
                ? `영업 점포 ${MIN_TURNOVER_ACTIVE}개 이상 동 기준`
                : metric === "active"
                  ? "폐업 기록 없음(영업/정상) 기준"
                  : `최근 5년 코호트 ${MIN_SURVIVAL_COHORT}개 이상 동 기준`}
        </span>
        <span className="end" style={{ marginLeft: "auto" }}>
          누르면 그 동으로
        </span>
      </RankFoot>
    </>
  );
}
