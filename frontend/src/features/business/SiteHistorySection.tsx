import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp, History } from "lucide-react";
import {
  businessCategoryDisplay,
  fetchBusinessSiteHistory,
  type SiteHistory,
  type SiteHistoryMatchScope,
} from "../../data/business";
import { formatCount, formatDate } from "../../lib/format";
import popupStyles from "./MapPopup.module.css";
import statusStyles from "./BusinessStatus.module.css";

const historyCache = new Map<number, SiteHistory>();
const MAX_CACHE_ENTRIES = 120;

function formatDuration(days: number | null | undefined): string | null {
  if (days == null || !Number.isFinite(days) || days < 0) return null;
  if (days < 30) return `${days}일`;
  const totalMonths = Math.round(days / 30.4375);
  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;
  if (years === 0) return `${months}개월`;
  if (months === 0) return `${years}년`;
  return `${years}년 ${months}개월`;
}

function matchScopeLabel(scope: Exclude<SiteHistoryMatchScope, "SELF">): string {
  if (scope === "SAME_UNIT") return "같은 층·호 직전";
  if (scope === "SAME_FLOOR") return "같은 층 직전";
  return "같은 건물 직전";
}

function shortDateRange(permittedAt: string | null, closedAt: string | null): string {
  const open = formatDate(permittedAt) ?? "개업일 미상";
  const close = closedAt ? (formatDate(closedAt) ?? "폐업") : "영업중";
  return `${open} – ${close}`;
}

export default function SiteHistorySection({
  businessId,
  enabled,
  onSelectBusiness,
}: {
  businessId: number;
  enabled: boolean;
  onSelectBusiness: (id: number) => void;
}) {
  const cached = historyCache.get(businessId) ?? null;
  const [fetched, setFetched] = useState<{
    data: SiteHistory | null;
    error: boolean;
  } | null>(null);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (!enabled || historyCache.has(businessId)) return;
    const controller = new AbortController();
    fetchBusinessSiteHistory(businessId, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        if (historyCache.size >= MAX_CACHE_ENTRIES) {
          const oldest = historyCache.keys().next().value;
          if (oldest !== undefined) historyCache.delete(oldest);
        }
        historyCache.set(businessId, data);
        setFetched({ data, error: false });
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setFetched({ data: null, error: true });
        }
      });
    return () => controller.abort();
  }, [businessId, enabled]);

  if (!enabled) return null;

  const data = cached ?? fetched?.data ?? null;
  const error = !cached && (fetched?.error ?? false);
  const loading = !cached && fetched === null;

  if (loading) {
    return (
      <section className={popupStyles["site-history"]} aria-label="이 자리 개폐업 이력">
        <div className={popupStyles["site-history-head"]}>
          <History aria-hidden="true" />
          <span>이 자리 이력</span>
        </div>
        <p className={popupStyles["site-history-status"]} role="status">
          건물 개폐업 이력을 불러오는 중…
        </p>
      </section>
    );
  }

  if (error || !data) return null;

  const { summary, unitSummary, previousBusiness, timeline, totalTimelineCount, targetUnitLabel } =
    data;
  const medianLabel = formatDuration(summary.medianDurationDays);
  const unitMedianLabel = formatDuration(unitSummary?.medianDurationDays);
  const hasMultipleRecords = summary.totalCount > 1;

  return (
    <section className={popupStyles["site-history"]} aria-label="이 자리 개폐업 이력">
      <div className={popupStyles["site-history-head"]}>
        <History aria-hidden="true" />
        <span>이 자리 이력</span>
        {targetUnitLabel && <span className="dn-tag is-flat">{targetUnitLabel}</span>}
      </div>

      {previousBusiness && (
        <button
          type="button"
          className={popupStyles["site-history-prev"]}
          onClick={() => onSelectBusiness(previousBusiness.id)}
        >
          <span className={popupStyles["site-history-prev-top"]}>
            <span className={popupStyles["site-history-scope"]}>
              {matchScopeLabel(previousBusiness.matchScope)}
            </span>
            {previousBusiness.possibleTransfer && (
              <span className="dn-tag is-flat">명의변경 추정</span>
            )}
          </span>
          <span className={popupStyles["site-history-prev-name"]}>
            {previousBusiness.name}
            <span className={popupStyles["site-history-prev-cat"]}>
              {businessCategoryDisplay({
                ...previousBusiness,
                brandReclassified: false,
              }).primary}
            </span>
          </span>
          <span className={`${popupStyles["site-history-prev-meta"]} dn-num`}>
            {shortDateRange(previousBusiness.permittedAt, previousBusiness.closedAt)}
            {formatDuration(previousBusiness.durationDays) &&
              ` · ${formatDuration(previousBusiness.durationDays)}`}
          </span>
        </button>
      )}

      <div className={`${popupStyles["site-history-summary"]} dn-num`}>
        {hasMultipleRecords ? (
          <>
            <p>
              같은 건물 누적 <strong>{formatCount(summary.totalCount)}곳</strong> (영업{" "}
              {formatCount(summary.activeCount)} · 폐업 {formatCount(summary.closedCount)})
            </p>
            <p>
              최근 5년 폐업 <strong>{formatCount(summary.recent5yClosedCount)}곳</strong>
              {medianLabel && <> · 중앙 유지 {medianLabel}</>}
            </p>
            {unitSummary && (
              <p className={popupStyles["site-history-unit-line"]}>
                {unitSummary.unitLabel}: 누적 {formatCount(unitSummary.totalCount)}곳 · 폐업{" "}
                {formatCount(unitSummary.closedCount)}곳
                {unitMedianLabel && <> · 중앙 {unitMedianLabel}</>}
              </p>
            )}
          </>
        ) : (
          <p>같은 건물에서 확인된 다른 정상 인허가 기록이 없습니다.</p>
        )}
      </div>

      {timeline.length > 1 && (
        <>
          <button
            type="button"
            className={popupStyles["site-history-toggle"]}
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
          >
            <span>
              {expanded
                ? "이력 접기"
                : `전체 이력 보기 (${formatCount(totalTimelineCount)}건)`}
            </span>
            {expanded ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
          </button>

          {expanded && (
            <ul className={popupStyles["site-history-timeline"]}>
              {timeline.map((item) => {
                const dur = formatDuration(item.durationDays);
                const cat = businessCategoryDisplay({ ...item, brandReclassified: false }).primary;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      className={`${popupStyles["site-history-row"]}${item.current ? ` ${popupStyles["is-current"]}` : ""}`}
                      disabled={item.current}
                      onClick={() => onSelectBusiness(item.id)}
                    >
                      <i
                        className={
                          item.closedAt ? statusStyles["mark-close"] : statusStyles["mark-open"]
                        }
                        aria-hidden="true"
                      />
                      <span className={popupStyles["site-history-row-body"]}>
                        <span className={popupStyles["site-history-row-title"]}>
                          <span className={popupStyles["site-history-row-name"]}>{item.name}</span>
                          {item.current && <span className="dn-tag is-flat">현재</span>}
                          {item.unitLabel && (
                            <span className={popupStyles["site-history-row-unit"]}>
                              {item.unitLabel}
                            </span>
                          )}
                        </span>
                        <span className={`${popupStyles["site-history-row-meta"]} dn-num`}>
                          {cat} · {shortDateRange(item.permittedAt, item.closedAt)}
                          {dur && ` (${dur})`}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      <p className={popupStyles["site-history-footnote"]}>
        전 업종·전체 기간 기준
        {summary.excludedNoiseCount > 0 &&
          ` (단기·당일취소 ${formatCount(summary.excludedNoiseCount)}건 제외)`}
        . 행정 주소 기준이라 실제 호실과 다를 수 있습니다.
      </p>
    </section>
  );
}
