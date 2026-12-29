import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import type { ScopeInput } from "./report/benchmarks";
import type { RegionBoundaries } from "../../data/regionBoundaries";
import { createPortal } from "react-dom";
import type { ReactNode } from "react";
import {
  Check,
  ChevronLeft,
  Hospital,
  Info,
  Landmark,
  Link2,
  LocateFixed,
  School,
  ShoppingBasket,
  X,
} from "lucide-react";
import { formatCount, formatDate, formatDelta } from "../../lib/format";
import { slidingIndicator } from "../../lib/slidingIndicator";
import { MiniBars } from "../../ui/parts";
import { useIsMobile } from "../../ui/useIsMobile";
import { useScrollFade } from "../../ui/useScrollFade";
import { formatMonth, type AnnualFlowSeries } from "../playback/playbackSeries";
import type { DongDetail } from "./dongStatistics";
import type { DongInfraSummary } from "./useDongInfraSummary";
import type { DongSemasSummary } from "./semasStores";
import type { DongEconomyContext } from "./useDongEconomyContext";
import { MIN_DENSITY_POPULATION, MIN_SURVIVAL_COHORT, MIN_TURNOVER_ACTIVE } from "./permitMetrics";
import type {
  ChildRankItem,
  DongReportCategoryRow,
  DongReportModel,
  DongReportRankBar,
} from "./dongReport";
import styles from "./DongReportDrawer.module.css";

type ReportTab = "report" | "rank";
type MeasureKey = "점포" | "순증" | "회전율" | "생존율" | "업력";
type ChildSortKey = "점포" | "순증" | "생존율";
type RankSubTab = "area" | "dong" | "station" | "market";

const ALL_TABS: { id: ReportTab; label: string }[] = [
  { id: "report", label: "리포트" },
  { id: "rank", label: "순위" },
];

const MEASURES: MeasureKey[] = ["점포", "순증", "회전율", "생존율", "업력"];
const AGE_LABELS = ["0", "10", "20", "30", "40", "50", "60", "70", "80", "90", "100+"] as const;
const SIZE_LABELS = ["1인", "2인", "3인", "4인", "5인+"] as const;

function measureValue(row: DongReportCategoryRow, key: MeasureKey): number | null {
  switch (key) {
    case "점포":
      return row.active;
    case "순증":
      return row.open12m - row.close12m;
    case "회전율":
      return row.turnoverRate;
    case "생존율":
      return row.survival3;
    case "업력":
      return row.avgTenureYears;
  }
}

function formatMeasureValue(val: number, key: MeasureKey): string {
  switch (key) {
    case "점포":
      return formatCount(val);
    case "순증":
      return formatDelta(val);
    case "회전율":
    case "생존율":
      return `${Math.round(val)}%`;
    case "업력":
      return `${val.toFixed(1)}년`;
  }
}

export function ReportHeaderActions({ onFocus }: { onFocus: () => void }) {
  const [copied, setCopied] = useState(false);
  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* ignore clipboard denial */
    }
  };
  return (
    <>
      <button
        type="button"
        className="dn-iconbtn"
        aria-label="링크 복사"
        data-tip={copied ? "링크 복사됨" : "링크 복사"}
        onClick={handleCopyLink}
      >
        {copied ? <Check aria-hidden="true" /> : <Link2 aria-hidden="true" />}
      </button>
      <button
        type="button"
        className="dn-iconbtn"
        aria-label="지도에서 보기"
        data-tip="지도에서 보기"
        onClick={onFocus}
      >
        <LocateFixed aria-hidden="true" />
      </button>
    </>
  );
}

const Preview = import.meta.env.DEV ? lazy(() => import("./report/ReportBody")) : null;
const initialPreview =
  import.meta.env.DEV &&
  typeof location !== "undefined" &&
  new URLSearchParams(location.search).get("reportUI") === "j2";

export default function DongReportDrawer({
  previewInput,
  previewRegions,
  report,
  loading,
  error,
  detail,
  annualFlow,
  currentMonth,
  period,
  selectedCategory,
  onSelectCategory,
  onFocusDong,
  onBack,
  onCloseSheet,
  onPickArea,
  onPickDong,
  hasStationRank = false,
  hasMarketRank = false,
  onExternalRankTab,
  rankBodyRef,
  semas,
  semasLoading,
  semasError,
  onRetrySemas,
  economy,
  economyLoading,
  infra,
  infraLoading,
}: {
  previewInput?: ScopeInput | null;
  previewRegions?: RegionBoundaries | null;
  report: DongReportModel | null;
  loading: boolean;
  error?: string;
  detail: DongDetail | null;
  annualFlow?: AnnualFlowSeries | null;
  currentMonth: number;
  period: string;
  selectedCategory: string;
  onSelectCategory: (categoryId: string) => void;
  onFocusDong: () => void;
  /** Steps up one geographic level (dong -> area -> region). */
  onBack: () => void;
  /** Closes the entire left sheet (X button). */
  onCloseSheet: () => void;
  onPickArea?: (areaCode: string) => void;
  onPickDong?: (dongCode: string) => void;
  hasStationRank?: boolean;
  hasMarketRank?: boolean;
  onExternalRankTab?: (tab: "station" | "market" | "biz") => void;
  rankBodyRef?: (el: HTMLDivElement | null) => void;
  semas: DongSemasSummary | null;
  semasLoading: boolean;
  semasError: string;
  onRetrySemas: () => void;
  economy: DongEconomyContext | null;
  economyLoading: boolean;
  infra: DongInfraSummary | null;
  infraLoading: boolean;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const bodyScrollRef = useRef<HTMLDivElement>(null);
  const mobile = useIsMobile();
  const [tab, setTab] = useState<ReportTab>("report");
  const [preview, setPreview] = useState(initialPreview);
  const [measure, setMeasure] = useState<MeasureKey>("점포");
  const [rankSub, setRankSub] = useState<RankSubTab>("area");
  const [childSort, setChildSort] = useState<ChildSortKey>("점포");
  const [showAllCats, setShowAllCats] = useState(false);
  const [showAllChildren, setShowAllChildren] = useState(false);
  const [copied, setCopied] = useState(false);
  const [tip, setTip] = useState<{ text: string; left: number; top: number } | null>(null);

  const hasChildRank = !!report && (report.childAreas.length > 0 || report.childDongs.length > 0);
  const hasRankTab = hasChildRank || hasStationRank || hasMarketRank;
  const activeTab: ReportTab = !hasRankTab && tab === "rank" ? "report" : tab;

  const availableRankSubs = useMemo<RankSubTab[]>(() => {
    const subs: RankSubTab[] = [];
    if (report && report.childAreas.length > 0) subs.push("area");
    if (report && report.childDongs.length > 0) subs.push("dong");
    if (hasStationRank) subs.push("station");
    if (hasMarketRank) subs.push("market");
    return subs;
  }, [report, hasStationRank, hasMarketRank]);
  const activeRankSub: RankSubTab = availableRankSubs.includes(rankSub)
    ? rankSub
    : (availableRankSubs[0] ?? "dong");

  useEffect(() => {
    if (activeTab === "rank" && (activeRankSub === "station" || activeRankSub === "market")) {
      onExternalRankTab?.(activeRankSub);
    } else {
      onExternalRankTab?.("biz");
    }
  }, [activeTab, activeRankSub, onExternalRankTab]);

  useEffect(() => {
    if (!report?.parentLabel) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onBack();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onBack, report?.parentLabel]);

  // Hover & focus tooltip for any [data-tip] inside this report (desktop only)
  useEffect(() => {
    const root = rootRef.current;
    if (!root || mobile) return;
    const hide = () => setTip(null);
    const show = (event: Event) => {
      const target = (event.target as Element | null)?.closest?.("[data-tip]");
      if (!target) {
        setTip(null);
        return;
      }
      const text = target.getAttribute("data-tip");
      if (!text) return;
      const r = target.getBoundingClientRect();
      const approxW = Math.min(220, text.length * 7.2 + 18);
      const left = Math.max(
        4,
        Math.min(window.innerWidth - approxW - 4, r.left + r.width / 2 - approxW / 2),
      );
      const top = r.top - 32 < 4 ? r.bottom + 6 : r.top - 30;
      setTip({ text, left, top });
    };
    root.addEventListener("mouseover", show);
    root.addEventListener("focusin", show);
    root.addEventListener("mouseleave", hide, true);
    root.addEventListener("focusout", hide);
    return () => {
      root.removeEventListener("mouseover", show);
      root.removeEventListener("focusin", show);
      root.removeEventListener("mouseleave", hide, true);
      root.removeEventListener("focusout", hide);
    };
  }, [mobile, preview, activeTab]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* ignore clipboard denial */
    }
  };

  const isPortalRank =
    !error &&
    !loading &&
    !!report &&
    activeTab === "rank" &&
    (activeRankSub === "station" || activeRankSub === "market");

  useEffect(() => {
    if (bodyScrollRef.current) bodyScrollRef.current.scrollTop = 0;
  }, [activeTab, activeRankSub, report?.code]);

  useScrollFade(bodyScrollRef, [
    activeTab,
    activeRankSub,
    report?.code,
    loading,
    mobile,
    isPortalRank,
    preview,
  ]);

  const header = !mobile && (
    <header className={styles.head}>
      <div className={styles.headLead}>
        {report?.parentLabel && (
          <button
            type="button"
            className={`dn-iconbtn ${styles.backBtn}`}
            aria-label={`${report.parentLabel}로 돌아가기`}
            data-tip={`${report.parentLabel}로 돌아가기`}
            onClick={onBack}
          >
            <ChevronLeft aria-hidden="true" />
          </button>
        )}
        <div className={styles.headText}>
          <small className="dn-num">{report ? report.eyebrow : "지역 리포트"}</small>
          <h2>{report ? report.name : "불러오는 중…"}</h2>
        </div>
      </div>
      <div className={styles.headActions}>
        <button
          type="button"
          className="dn-iconbtn"
          aria-label="링크 복사"
          data-tip={copied ? "링크 복사됨" : "링크 복사"}
          onClick={handleCopyLink}
        >
          {copied ? <Check aria-hidden="true" /> : <Link2 aria-hidden="true" />}
        </button>
        <button
          type="button"
          className="dn-iconbtn"
          aria-label="지도에서 보기"
          data-tip="지도에서 보기"
          onClick={onFocusDong}
        >
          <LocateFixed aria-hidden="true" />
        </button>
        <button
          type="button"
          className="dn-iconbtn"
          aria-label="패널 닫기"
          data-tip="패널 닫기"
          onClick={onCloseSheet}
        >
          <X aria-hidden="true" />
        </button>
      </div>
    </header>
  );
  const showPreview = preview && activeTab === "report" && !error && !loading;
  return (
    <div ref={rootRef} className={`${styles.root}${mobile ? ` ${styles.isMobile}` : ""}`}>
      {Preview && previewInput && report && showPreview ? (
        <Suspense fallback={<div role="status">리포트 준비 중…</div>}>
          <Preview
            input={previewInput}
            regions={previewRegions}
            report={report}
            header={header}
            onLegacy={() => setPreview(false)}
            onRank={hasRankTab ? () => setTab("rank") : undefined}
            onPickArea={onPickArea}
            onPickDong={onPickDong}
          />
        </Suspense>
      ) : (
        <>
          {header}
          {Preview && previewInput && (
            <button
              type="button"
              className={styles.previewButton}
              onClick={() => {
                setPreview(true);
                setTab("report");
              }}
            >
              J-2 보기
            </button>
          )}
          {/* 2 Tabs: 리포트 | 순위 */}
          {hasRankTab && (
            <div
              ref={slidingIndicator}
              className={styles.tabs}
              role="tablist"
              aria-label="패널 보기"
            >
              {ALL_TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === t.id}
                  onClick={() => setTab(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}

          {/* Scrollable Body (uses dn-scroll negative inline margin like RankPanel) */}
          <div className={styles.bodyWrap} role="tabpanel">
            {isPortalRank ? (
              <div className={styles.portalHost}>
                {availableRankSubs.length > 1 && (
                  <div
                    ref={slidingIndicator}
                    className="dn-seg is-full"
                    role="tablist"
                    aria-label="순위 종류"
                  >
                    {availableRankSubs.map((sub) => (
                      <button
                        key={sub}
                        type="button"
                        role="tab"
                        aria-selected={activeRankSub === sub}
                        onClick={() => {
                          setRankSub(sub);
                          setShowAllChildren(false);
                        }}
                      >
                        {RANK_SUB_LABELS[sub]}
                      </button>
                    ))}
                  </div>
                )}
                <div className={styles.rankPortalWrap} ref={rankBodyRef} />
              </div>
            ) : (
              <div ref={bodyScrollRef} className={`${styles.body} dn-scroll dn-scroll-fade`}>
                {error ? (
                  <div className={styles.emptyBox} role="alert">
                    리포트를 불러오지 못했습니다.
                  </div>
                ) : loading || !report ? (
                  <div className={styles.skelWrap} aria-busy="true">
                    <div className={styles.skelBar} style={{ width: "55%", height: 28 }} />
                    <div className={styles.skelBar} style={{ width: "100%", height: 64 }} />
                    <div className={styles.skelBar} style={{ width: "100%", height: 90 }} />
                    <div className={styles.skelBar} style={{ width: "100%", height: 70 }} />
                  </div>
                ) : activeTab === "rank" ? (
                  <div key="rank" className={styles.tabPane}>
                    <ScopeRankTab
                      report={report}
                      availableSubs={availableRankSubs}
                      activeSub={activeRankSub}
                      onSubChange={(sub) => {
                        setRankSub(sub);
                        setShowAllChildren(false);
                      }}
                      sortKey={childSort}
                      onSortChange={setChildSort}
                      showAll={showAllChildren}
                      onToggleShowAll={() => setShowAllChildren((v) => !v)}
                      onPickArea={(code) => {
                        setTab("report");
                        onPickArea?.(code);
                      }}
                      onPickDong={(code) => {
                        setTab("report");
                        onPickDong?.(code);
                      }}
                    />
                  </div>
                ) : (
                  <div key="report" className={styles.tabPane}>
                    <SummaryTab
                      report={report}
                      detail={detail}
                      annualFlow={annualFlow}
                      currentMonth={currentMonth}
                      period={period}
                      selectedCategory={selectedCategory}
                      onSelectCategory={onSelectCategory}
                    />
                    <CategoriesTab
                      report={report}
                      measure={measure}
                      onMeasure={setMeasure}
                      showAll={showAllCats}
                      onToggleShowAll={() => setShowAllCats((v) => !v)}
                      selectedCategory={selectedCategory}
                      onSelectCategory={onSelectCategory}
                      semas={semas}
                      semasLoading={semasLoading}
                    />
                    {semasError && (
                      <EmptyState
                        error
                        title="전체 상가 자료를 불러오지 못했습니다"
                        description={semasError}
                        actionLabel="다시 시도"
                        onAction={onRetrySemas}
                      />
                    )}
                    <CommercialTab
                      report={report}
                      economy={economy}
                      economyLoading={economyLoading}
                      infra={infra}
                      infraLoading={infraLoading}
                    />
                    <PopulationTab report={report} />
                    <UnifiedMoreFold report={report} semas={semas} economy={economy} />
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      )}
      {!mobile &&
        tip &&
        createPortal(
          <div className={styles.tip} role="tooltip" style={{ left: tip.left, top: tip.top }}>
            {tip.text}
          </div>,
          document.body,
        )}
    </div>
  );
}

/* ---------- Tab 1: 요약 ---------- */
function SummaryTab({
  report,
  detail,
  annualFlow,
  currentMonth,
  period,
  selectedCategory,
  onSelectCategory,
}: {
  report: DongReportModel;
  detail: DongDetail | null;
  annualFlow?: AnnualFlowSeries | null;
  currentMonth: number;
  period: string;
  selectedCategory: string;
  onSelectCategory: (id: string) => void;
}) {
  const flowOpen = detail ? detail.months.reduce((s, m) => s + m[0], 0) : report.summary.open12m;
  const flowClose = detail ? detail.months.reduce((s, m) => s + m[1], 0) : report.summary.close12m;
  const flowRange =
    detail && detail.months.length > 0
      ? `${formatMonth(currentMonth - detail.months.length + 1)} – ${formatMonth(currentMonth)}`
      : period;

  const hasSurvival =
    report.summary.c1 >= MIN_SURVIVAL_COHORT &&
    report.summary.c3 >= MIN_SURVIVAL_COHORT &&
    report.summary.c5 >= MIN_SURVIVAL_COHORT &&
    report.summary.survival1 !== null &&
    report.summary.survival3 !== null &&
    report.summary.survival5 !== null;

  const densityStr =
    report.densityPer1000 !== null &&
    report.population !== null &&
    report.population >= MIN_DENSITY_POPULATION
      ? `${report.densityPer1000.toFixed(1)}개`
      : null;
  const turnoverStr =
    report.summary.active >= MIN_TURNOVER_ACTIVE && report.summary.turnoverRate !== null
      ? `${report.summary.turnoverRate.toFixed(1)}%`
      : null;
  const tenureStr =
    report.summary.avgTenureYears !== null ? `${report.summary.avgTenureYears.toFixed(1)}년` : null;

  return (
    <>
      {/* Hero + District Rank Bars */}
      <section className={styles.sec}>
        <div className={styles.hero}>
          <div>
            <b>{formatCount(report.summary.active)}</b>
            <small>
              점포 · {report.scopeLabel}
              {selectedCategory && (
                <>
                  {" "}
                  <button
                    type="button"
                    className={styles.heroFilter}
                    onClick={() => onSelectCategory("")}
                  >
                    해제
                  </button>
                </>
              )}
            </small>
          </div>
          {report.districtActiveBars.length > 1 && (
            <RankBars
              bars={report.districtActiveBars}
              meCode={report.scopeLevel === "region" ? "" : report.code}
              unit="개"
              caption={
                report.rankBarCaption ? (
                  <>
                    {report.rankBarCaption.scope} <b>{report.rankBarCaption.at}위</b> /{" "}
                    {report.rankBarCaption.of}
                  </>
                ) : (
                  <>시군구 {report.districtActiveBars.length}곳</>
                )
              }
            />
          )}
        </div>
      </section>

      {/* 12-Month Open/Close Mirrored Bars */}
      {detail && detail.months.length > 0 && (
        <section className={styles.sec}>
          <div className={styles.secHead}>
            <span>개업과 폐업</span>
            <small className="dn-num">{flowRange}</small>
          </div>
          <div className={styles.flow12}>
            <div className={`${styles.splitSub} dn-num`}>
              <span className={styles.splitSubOpen}>
                <i className={styles.markOpen} /> 개업 {formatCount(flowOpen)}
              </span>
              <span>순증 {formatDelta(flowOpen - flowClose)}</span>
              <span className={styles.splitSubClose}>
                <i className={styles.markClose} /> 폐업 {formatCount(flowClose)}
              </span>
            </div>
            <MiniBars data={detail.months} height={64} />
          </div>
        </section>
      )}

      {/* Long-Term Annual Open/Close Line Chart (1990~) */}
      {annualFlow && annualFlow.years.length >= 2 && <AnnualFlowChart series={annualFlow} />}

      {/* Percentile Position among Region Dongs / Areas (omitted at province level) */}
      {report.percentiles && (
        <section className={styles.sec}>
          <div className={styles.secHead}>
            <span>{report.percentileScopeLabel}</span>
            <span className={styles.key}>
              <span>
                <i className={styles.keyMe} />
                {report.scopeLevel === "area" ? "이 지역" : "이 동"}
              </span>
              {!report.districtIsRegion && (
                <span>
                  <i className={styles.keyGu} />
                  {report.districtName}
                </span>
              )}
              <span>
                <i className={styles.keyMid} />
                중간 절반
              </span>
            </span>
          </div>
          <div className={styles.pos}>
            <PosRow
              label="점포 밀도"
              value={densityStr}
              me={report.percentiles.density.me}
              gu={report.percentiles.density.gu}
              regionName={report.regionName}
            />
            <PosRow
              label="회전율"
              value={turnoverStr}
              me={report.percentiles.turnover.me}
              gu={report.percentiles.turnover.gu}
              regionName={report.regionName}
            />
            <PosRow
              label="평균 업력"
              value={tenureStr}
              me={report.percentiles.tenure.me}
              gu={report.percentiles.tenure.gu}
              regionName={report.regionName}
            />
            <div className={styles.posAxis} aria-hidden="true">
              <span>
                <span>낮음</span>
                <span>높음</span>
              </span>
            </div>
          </div>
        </section>
      )}

      {/* Survival Curve */}
      {hasSurvival && (
        <section className={styles.sec}>
          <div className={styles.secHead}>
            <span>문 연 뒤 살아남은 비율</span>
            <span className={styles.key}>
              <span>
                <i className={styles.keyMe} />
                {report.scopeLevel === "region" ? report.regionName : "이 지역"}
              </span>
              {report.scopeLevel !== "region" && (
                <span>
                  <i className={styles.keyLn} />
                  {report.regionName}
                </span>
              )}
            </span>
          </div>
          <div className={styles.lineWrap}>
            <LineChart
              xs={[0, 1, 3, 5]}
              ys={[100, report.summary.survival1!, report.summary.survival3!, report.summary.survival5!]}
              refYs={
                report.scopeLevel !== "region" &&
                report.region.survival1 !== null &&
                report.region.survival3 !== null &&
                report.region.survival5 !== null
                  ? [100, report.region.survival1, report.region.survival3, report.region.survival5]
                  : undefined
              }
              max={100}
              dots={[1, 2, 3]}
              labels={[1, 2, 3]}
              formatLabel={(v) => `${v.toFixed(0)}%`}
              tipFor={(i) => {
                const yr = [0, 1, 3, 5][i];
                const mine = [100, report.summary.survival1!, report.summary.survival3!, report.summary.survival5!][i];
                const reg = [100, report.region.survival1, report.region.survival3, report.region.survival5][i];
                return `${yr}년 ${mine.toFixed(1)}%${report.scopeLevel !== "region" && reg != null ? ` · ${report.regionName} ${reg.toFixed(1)}%` : ""}`;
              }}
              ticks={["개업", "1년", "3년", "5년"]}
            />
          </div>
        </section>
      )}
    </>
  );
}

/* ---------- Tab 2: 업종 ---------- */
function CategoriesTab({
  report,
  measure,
  onMeasure,
  showAll,
  onToggleShowAll,
  selectedCategory,
  onSelectCategory,
  semas,
  semasLoading,
}: {
  report: DongReportModel;
  measure: MeasureKey;
  onMeasure: (m: MeasureKey) => void;
  showAll: boolean;
  onToggleShowAll: () => void;
  selectedCategory: string;
  onSelectCategory: (id: string) => void;
  semas: DongSemasSummary | null;
  semasLoading: boolean;
}) {
  const ranked = useMemo(() => {
    const active = report.categories.filter(
      (c) => !c.excludeFromRank && (c.active > 0 || c.open12m + c.close12m > 0),
    );
    return active.sort((a, b) => {
      const av = measureValue(a, measure);
      const bv = measureValue(b, measure);
      if (av === null && bv === null) return b.active - a.active;
      if (av === null) return 1;
      if (bv === null) return -1;
      return bv - av || b.active - a.active;
    });
  }, [report.categories, measure]);

  const visible = showAll ? ranked : ranked.slice(0, 10);
  const isNet = measure === "순증";
  const maxVal = useMemo(() => {
    if (isNet) {
      return Math.max(1, ...ranked.map((c) => Math.max(c.open12m, c.close12m)));
    }
    return Math.max(1, ...ranked.map((c) => measureValue(c, measure) ?? 0));
  }, [ranked, measure, isNet]);

  const semasMix = useMemo(() => {
    if (!semas || semas.total <= 0) return [];
    const nonZero = semas.majors.filter((m) => m.count > 0);
    const top5 = nonZero.slice(0, 5);
    const restCount = nonZero.slice(5).reduce((s, m) => s + m.count, 0);
    const items = top5.map((m, i) => ({
      id: m.id,
      name: m.name,
      count: m.count,
      share: Math.round(m.share),
      color: `var(--mix-${i + 1})`,
    }));
    if (restCount > 0) {
      items.push({
        id: "other",
        name: "그 밖",
        count: restCount,
        share: Math.round((restCount / semas.total) * 100),
        color: "var(--mix-other)",
      });
    }
    return items;
  }, [semas]);

  const semasRankScope = semas?.districtIsRegion ? semas.regionLabel : semas?.districtLabel;
  const semasRank = semas?.districtIsRegion ? semas.rankInRegion : semas?.rankInDistrict;

  return (
    <>
      <section className={styles.sec}>
        <div className={styles.secHead}>
          <span>업종별</span>
          <small className="dn-num">
            {showAll ? `전체 ${ranked.length}` : `상위 ${Math.min(10, ranked.length)} / ${ranked.length}`}
          </small>
        </div>
        <div className={styles.measWrap}>
          <div ref={slidingIndicator} className="dn-seg is-full" role="group" aria-label="업종 지표">
            {MEASURES.map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={measure === k}
                onClick={() => onMeasure(k)}
              >
                {k}
              </button>
            ))}
          </div>
          <div className={styles.meas}>
            {visible.map((c) => {
              const v = measureValue(c, measure);
              const pressed = selectedCategory === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={pressed}
                  data-tip={`${c.name} ${formatCount(c.active)}개 · 개업 ${formatCount(c.open12m)} · 폐업 ${formatCount(c.close12m)}`}
                  onClick={() => onSelectCategory(pressed ? "" : c.id)}
                >
                  <span className={styles.measNm}>{c.name}</span>
                  {isNet ? (
                    <span className={styles.measNet} aria-hidden="true">
                      <span>
                        {c.close12m > 0 && (
                          <i
                            className={styles.measNetClose}
                            style={{ width: `${(c.close12m / maxVal) * 100}%` }}
                          />
                        )}
                      </span>
                      <span>
                        {c.open12m > 0 && (
                          <i
                            className={styles.measNetOpen}
                            style={{ width: `${(c.open12m / maxVal) * 100}%` }}
                          />
                        )}
                      </span>
                    </span>
                  ) : (
                    <span className={styles.measTr} aria-hidden="true">
                      {v !== null && v > 0 && (
                        <i style={{ width: `${Math.min(100, (v / maxVal) * 100)}%` }} />
                      )}
                    </span>
                  )}
                  <span className={v === null ? styles.measValNa : styles.measVal}>
                    {v === null ? "표본 적음" : formatMeasureValue(v, measure)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        {ranked.length > 10 && (
          <button type="button" className="dn-btn" onClick={onToggleShowAll}>
            {showAll ? "상위 10개만 보기" : "모두 보기"}
          </button>
        )}
      </section>

      {/* 전체 상가 (소진공) */}
      {(semasLoading || semas) && (
        <section className={styles.sec}>
          <div className={styles.secHead}>
            <span>전체 상가</span>
            <small>인허가 없는 업종 포함</small>
          </div>
          {semasLoading || !semas ? (
            <div className={styles.skelBar} style={{ width: "100%", height: 48 }} />
          ) : (
            <>
              <div className={styles.hero}>
                <div>
                  <b>{formatCount(semas.total)}</b>
                  <small>곳 · {semas.asOfMonth}</small>
                </div>
                {semas.districtBars.length > 1 && semasRank && (
                  <RankBars
                    bars={semas.districtBars}
                    meCode={report.code}
                    unit="곳"
                    caption={
                      <>
                        {semasRankScope} <b>{semasRank.at}위</b> / {semasRank.of}
                      </>
                    }
                  />
                )}
              </div>
              {semasMix.length > 0 && (
                <>
                  <div className={styles.mix} aria-hidden="true">
                    {semasMix.map((d) => (
                      <i
                        key={d.id}
                        style={{ flex: `${Math.max(1, d.count)} 1 0`, background: d.color }}
                        data-tip={`${d.name} ${formatCount(d.count)}곳 · ${d.share}%`}
                      />
                    ))}
                  </div>
                  <ul className={styles.mixKey}>
                    {semasMix.map((d) => (
                      <li key={d.id}>
                        <i style={{ background: d.color }} />
                        <span>{d.name}</span>
                        <b>{d.share}%</b>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          )}
        </section>
      )}
    </>
  );
}

/* ---------- Tab 3: 상권 ---------- */
function CommercialTab({
  report,
  economy,
  economyLoading,
  infra,
  infraLoading,
}: {
  report: DongReportModel;
  economy: DongEconomyContext | null;
  economyLoading: boolean;
  infra: DongInfraSummary | null;
  infraLoading: boolean;
}) {
  const sgis = economy?.sgis ?? null;
  const rents = economy?.rents ?? [];
  const residents = report.population ?? 0;
  const hasDuo = sgis && (residents > 0 || sgis.workers > 0);
  const hasAny = hasDuo || rents.length > 0 || (infra && (infra.stations.length > 0 || true));

  if (!economyLoading && !infraLoading && !hasAny) {
    return null;
  }

  return (
    <>
      {hasDuo && sgis && (
        <section className={styles.sec}>
          <div className={styles.secHead}>
            <span>사는 사람과 일하는 사람</span>
            <small className="dn-num">{sgis.year}년</small>
          </div>
          <div className={styles.duo}>
            <div className={styles.duoNums}>
              <span>
                사는 사람<b>{formatCount(residents)}</b>
              </span>
              <span>
                일하는 사람<b>{formatCount(sgis.workers)}</b>
              </span>
            </div>
            <div className={styles.duoBar}>
              <i
                style={{ flex: Math.max(1, residents) }}
                data-tip={`사는 사람 ${formatCount(residents)}명`}
              />
              <i
                style={{ flex: Math.max(1, sgis.workers) }}
                data-tip={`일하는 사람 ${formatCount(sgis.workers)}명 · 사업체 ${formatCount(sgis.businesses)}개`}
              />
            </div>
          </div>
        </section>
      )}

      {rents.map((r) => {
        const rows = [
          { label: "소규모", rent: r.smallRent, vac: r.smallVacancy },
          { label: "중대형", rent: r.largeRent, vac: r.largeVacancy },
          { label: "집합", rent: r.complexRent, vac: r.complexVacancy },
        ].filter((x) => x.rent !== null || x.vac !== null);
        if (!rows.length) return null;
        const maxRent = Math.max(1, ...rows.map((x) => x.rent ?? 0));
        const maxVac = Math.max(1, ...rows.map((x) => x.vac ?? 0));
        return (
          <section key={r.name} className={styles.sec}>
            <div className={styles.secHead}>
              <span>{r.name} 상권</span>
              <small>2026년 2분기</small>
            </div>
            <div className={styles.rentBars}>
              <span />
              <small>월 임대료 · 원/㎡</small>
              <small>공실률</small>
              {rows.map((x) => (
                <RentRow
                  key={x.label}
                  label={x.label}
                  rent={x.rent}
                  vac={x.vac}
                  maxRent={maxRent}
                  maxVac={maxVac}
                />
              ))}
            </div>
          </section>
        );
      })}

      {infra && infra.stations.length > 0 && (
        <section className={styles.sec}>
          <div className={styles.secHead}>
            <span>지하철역</span>
          </div>
          <div className={styles.stations}>
            {infra.stations.slice(0, 8).map((s) => (
              <span
                key={s.name}
                style={{ "--line-color": s.color } as React.CSSProperties}
                data-tip={`${s.lines.join("·") || "지하철"} · ${s.inDong ? "동 안" : "인접"}`}
              >
                <i />
                {s.name}
                {s.inDong && <small>동 안</small>}
              </span>
            ))}
          </div>
        </section>
      )}

      {infra && (
        <section className={styles.sec}>
          <div className={styles.secHead}>
            <span>동 안 시설</span>
          </div>
          <div className={styles.facs}>
            <FacItem icon={School} label="학교" count={infra.schools} names={infra.schoolNames} />
            <FacItem
              icon={Landmark}
              label="문화시설"
              count={infra.culture}
              names={infra.cultureNames}
            />
            <FacItem
              icon={Hospital}
              label="종합병원"
              count={infra.hospitals}
              names={infra.hospitalNames}
            />
            <FacItem
              icon={ShoppingBasket}
              label="전통시장"
              count={infra.markets}
              names={infra.marketNames}
            />
          </div>
        </section>
      )}
    </>
  );
}

/* ---------- Tab 4: 인구 ---------- */
function PopulationTab({ report }: { report: DongReportModel }) {
  const demo = report.demographics;
  if (!demo) {
    return null;
  }

  const series = demo.yearlySeries;
  const firstPop = series[0];
  const lastPop = series.at(-1);
  const pctSinceFirst =
    firstPop && lastPop && firstPop.population > 0 && series.length > 1
      ? Math.round(((lastPop.population - firstPop.population) / firstPop.population) * 100)
      : null;

  const ageShares =
    demo.ages && demo.population > 0 ? demo.ages.map((n) => (n / demo.population) * 100) : null;
  const sizeShares =
    demo.householdSizes && demo.households && demo.households > 0
      ? demo.householdSizes.map((n) => (n / demo.households!) * 100)
      : null;

  return (
    <>
      <section className={styles.sec}>
        <div className={styles.hero}>
          <div>
            <b>{formatCount(demo.population)}</b>
            <small>명 · {demo.month}</small>
          </div>
          {series.length > 1 && firstPop && lastPop && (
            <div className={styles.rank}>
              <LineChart
                compact
                xs={series.map((_, i) => i)}
                ys={series.map((s) => s.population)}
                min={Math.min(...series.map((s) => s.population)) * 0.94}
                max={Math.max(...series.map((s) => s.population)) * 1.04}
                dots={[series.length - 1]}
                tipFor={(i) => `${series[i]!.year}년 ${formatCount(series[i]!.population)}명`}
              />
              {pctSinceFirst !== null && (
                <small>
                  {firstPop.year}년보다 <b>{formatDelta(pctSinceFirst)}%</b>
                </small>
              )}
            </div>
          )}
        </div>
      </section>

      {ageShares && (
        <section className={styles.sec}>
          <div className={styles.secHead}>
            <span>연령</span>
            <span className={styles.key}>
              <span>
                <i className={styles.keyMe} />
                {report.scopeLevel === "region" ? report.regionName : "이 지역"}
              </span>
              {demo.regionAgeShares && (
                <span>
                  <i className={styles.keyLnInk} />
                  {report.regionName}
                </span>
              )}
            </span>
          </div>
          <RefCols
            me={ageShares}
            refVals={demo.regionAgeShares}
            labels={[...AGE_LABELS]}
            regionName={report.regionName}
            isAge
          />
        </section>
      )}

      {sizeShares && (
        <section className={styles.sec}>
          <div className={styles.secHead}>
            <span>세대원 수</span>
            <small className="dn-num">
              {demo.households !== null ? `${formatCount(demo.households)}세대` : ""}
            </small>
          </div>
          <RefCols
            me={sizeShares}
            refVals={demo.regionHouseholdSizeShares}
            labels={[...SIZE_LABELS]}
            regionName={report.regionName}
          />
        </section>
      )}
    </>
  );
}

function UnifiedMoreFold({
  report,
  semas,
  economy,
}: {
  report: DongReportModel;
  semas: DongSemasSummary | null;
  economy: DongEconomyContext | null;
}) {
  const densityStr =
    report.densityPer1000 !== null &&
    report.population !== null &&
    report.population >= MIN_DENSITY_POPULATION
      ? `${report.densityPer1000.toFixed(1)}개`
      : "—";
  const turnoverStr =
    report.summary.active >= MIN_TURNOVER_ACTIVE && report.summary.turnoverRate !== null
      ? `${report.summary.turnoverRate.toFixed(1)}%`
      : "—";
  const tenureStr =
    report.summary.avgTenureYears !== null ? `${report.summary.avgTenureYears.toFixed(1)}년` : "—";
  const sgis = economy?.sgis ?? null;
  const demo = report.demographics;

  return (
    <MoreFold
      table={
        <div style={{ display: "grid", gap: 14 }}>
          <table className={styles.cmpTable}>
            <thead>
              <tr>
                <td />
                <th scope="col">{report.scopeLevel === "region" ? report.regionName : "이 지역"}</th>
                {!report.districtIsRegion && <th scope="col">{report.districtName}</th>}
                {report.scopeLevel !== "region" && <th scope="col">{report.regionName}</th>}
              </tr>
            </thead>
            <tbody>
              <CmpRow
                label="천명당 점포"
                me={densityStr}
                gu={report.district.densityPer1000 !== null ? `${report.district.densityPer1000.toFixed(1)}개` : "—"}
                reg={report.region.densityPer1000 !== null ? `${report.region.densityPer1000.toFixed(1)}개` : "—"}
                hideGu={report.districtIsRegion}
                hideReg={report.scopeLevel === "region"}
              />
              <CmpRow
                label="연간 회전율"
                me={turnoverStr}
                gu={report.district.turnoverRate !== null ? `${report.district.turnoverRate.toFixed(1)}%` : "—"}
                reg={report.region.turnoverRate !== null ? `${report.region.turnoverRate.toFixed(1)}%` : "—"}
                hideGu={report.districtIsRegion}
                hideReg={report.scopeLevel === "region"}
              />
              <CmpRow
                label="1년 생존율"
                me={report.summary.c1 >= MIN_SURVIVAL_COHORT && report.summary.survival1 !== null ? `${report.summary.survival1.toFixed(1)}%` : "—"}
                gu={report.district.survival1 !== null ? `${report.district.survival1.toFixed(1)}%` : "—"}
                reg={report.region.survival1 !== null ? `${report.region.survival1.toFixed(1)}%` : "—"}
                hideGu={report.districtIsRegion}
                hideReg={report.scopeLevel === "region"}
              />
              <CmpRow
                label="3년 생존율"
                me={report.summary.c3 >= MIN_SURVIVAL_COHORT && report.summary.survival3 !== null ? `${report.summary.survival3.toFixed(1)}%` : "—"}
                gu={report.district.survival3 !== null ? `${report.district.survival3.toFixed(1)}%` : "—"}
                reg={report.region.survival3 !== null ? `${report.region.survival3.toFixed(1)}%` : "—"}
                hideGu={report.districtIsRegion}
                hideReg={report.scopeLevel === "region"}
              />
              <CmpRow
                label="5년 생존율"
                me={report.summary.c5 >= MIN_SURVIVAL_COHORT && report.summary.survival5 !== null ? `${report.summary.survival5.toFixed(1)}%` : "—"}
                gu={report.district.survival5 !== null ? `${report.district.survival5.toFixed(1)}%` : "—"}
                reg={report.region.survival5 !== null ? `${report.region.survival5.toFixed(1)}%` : "—"}
                hideGu={report.districtIsRegion}
                hideReg={report.scopeLevel === "region"}
              />
              <CmpRow
                label="평균 업력"
                me={tenureStr}
                gu={report.district.avgTenureYears !== null ? `${report.district.avgTenureYears.toFixed(1)}년` : "—"}
                reg={report.region.avgTenureYears !== null ? `${report.region.avgTenureYears.toFixed(1)}년` : "—"}
                hideGu={report.districtIsRegion}
                hideReg={report.scopeLevel === "region"}
              />
            </tbody>
          </table>
          {(sgis || demo) && (
            <dl className="dn-kv dn-num">
              {sgis && (
                <>
                  <dt>직주비 (종사자 ÷ 인구)</dt>
                  <dd>{sgis.jobRatio !== null ? sgis.jobRatio.toFixed(2) : "—"}</dd>
                  <dt>종사자 / 사업체</dt>
                  <dd>
                    {formatCount(sgis.workers)}명 / {formatCount(sgis.businesses)}개
                  </dd>
                </>
              )}
              {demo && (
                <>
                  <dt>1인 세대 비중</dt>
                  <dd>{demo.singleShare !== null ? `${demo.singleShare.toFixed(1)}%` : "—"}</dd>
                  <dt>20–39세 / 60세 이상</dt>
                  <dd>
                    {demo.youngShare !== null ? `${demo.youngShare.toFixed(1)}%` : "—"} /{" "}
                    {demo.seniorShare !== null ? `${demo.seniorShare.toFixed(1)}%` : "—"}
                  </dd>
                </>
              )}
            </dl>
          )}
        </div>
      }
      info={`인허가 15업종: 행정안전부 LOCALDATA ${formatDate(report.asOf)} (당일 폐업·45일 이하 한시 제외). 전체 상가: 소상공인시장진흥공단 ${semas?.asOfMonth ?? "2026.09"} (비인허가 포함, 인허가 수치와 합산 금지). 직주비·종사자: 통계청 SGIS 2024년. 임대료·공실률: 한국부동산원 2026.2Q. 인구: 행정안전부 주민등록 인구통계${demo ? ` ${demo.month}` : ""}.`}
    />
  );
}

/* ---------- Shared Visualization Primitives ---------- */
function RankBars({
  bars,
  meCode,
  unit,
  caption,
}: {
  bars: DongReportRankBar[];
  meCode: string;
  unit: string;
  caption: ReactNode;
}) {
  const max = Math.max(1, bars[0]?.value ?? 1);
  return (
    <div className={styles.rank}>
      <div className={styles.rankBars}>
        {bars.map((d) => (
          <i
            key={d.code}
            className={d.code === meCode ? styles.isMe : undefined}
            style={{ height: `${Math.max(4, (d.value / max) * 100)}%` }}
            data-tip={`${d.name} ${formatCount(d.value)}${unit}`}
          />
        ))}
      </div>
      <small>{caption}</small>
    </div>
  );
}

function AnnualFlowChart({ series }: { series: AnnualFlowSeries }) {
  const { years, partial, maxValue } = series;
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const chartRef = useRef<HTMLDivElement>(null);

  const n = years.length;
  const xOf = (i: number) => (n > 1 ? (i / (n - 1)) * 100 : 50);
  const yOf = (v: number) => (maxValue > 0 ? 100 - (v / maxValue) * 100 : 100);

  const openPts = years.map((pt, i) => `${xOf(i).toFixed(2)},${yOf(pt.open).toFixed(2)}`).join(" ");
  const closePts = years.map((pt, i) => `${xOf(i).toFixed(2)},${yOf(pt.close).toFixed(2)}`).join(" ");

  // Segment crossover polygons: teal when open >= close, orange when close > open
  const fills: { points: string; isOpen: boolean }[] = [];
  for (let i = 0; i < n - 1; i++) {
    const a = years[i];
    const b = years[i + 1];
    const x1 = xOf(i);
    const x2 = xOf(i + 1);
    const yo1 = yOf(a.open);
    const yc1 = yOf(a.close);
    const yo2 = yOf(b.open);
    const yc2 = yOf(b.close);
    const d1 = a.open - a.close;
    const d2 = b.open - b.close;
    if ((d1 >= 0 && d2 >= 0) || (d1 <= 0 && d2 <= 0)) {
      fills.push({
        points: `${x1.toFixed(2)},${yo1.toFixed(2)} ${x2.toFixed(2)},${yo2.toFixed(2)} ${x2.toFixed(2)},${yc2.toFixed(2)} ${x1.toFixed(2)},${yc1.toFixed(2)}`,
        isOpen: d1 + d2 >= 0,
      });
    } else {
      const t = d1 / (d1 - d2);
      const xm = x1 + t * (x2 - x1);
      const ym = yo1 + t * (yo2 - yo1);
      fills.push({
        points: `${x1.toFixed(2)},${yo1.toFixed(2)} ${xm.toFixed(2)},${ym.toFixed(2)} ${x1.toFixed(2)},${yc1.toFixed(2)}`,
        isOpen: d1 >= 0,
      });
      fills.push({
        points: `${xm.toFixed(2)},${ym.toFixed(2)} ${x2.toFixed(2)},${yo2.toFixed(2)} ${x2.toFixed(2)},${yc2.toFixed(2)}`,
        isOpen: d2 >= 0,
      });
    }
  }

  const activeIdx = hoverIdx !== null && hoverIdx < n ? hoverIdx : n - 1;
  const active = years[activeIdx];
  const firstYear = years[0].year;
  const lastYear = years[n - 1].year;

  const axisYears: number[] = [firstYear];
  for (let y = Math.ceil((firstYear + 1) / 10) * 10; y < lastYear - 2; y += 10) {
    axisYears.push(y);
  }
  axisYears.push(lastYear);

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = chartRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    setHoverIdx(Math.round(ratio * (n - 1)));
  };

  return (
    <section className={styles.sec}>
      <div className={styles.secHead}>
        <span>장기 개·폐업 추이</span>
        <small className="dn-num">
          {firstYear}~{lastYear}년 · 연간
        </small>
      </div>
      <div className={styles.annualWrap}>
        <div className={`${styles.annualHead} dn-num`}>
          <span className={styles.annualYr}>{active.year}년</span>
          <span className={styles.splitSubOpen}>
            <i className={styles.markOpen} /> 개업 {formatCount(active.open)}
          </span>
          <span>순증 {formatDelta(active.open - active.close)}</span>
          <span className={styles.splitSubClose}>
            <i className={styles.markClose} /> 폐업 {formatCount(active.close)}
          </span>
        </div>
        <div
          ref={chartRef}
          className={styles.annualChart}
          onPointerMove={onPointerMove}
          onPointerLeave={() => setHoverIdx(null)}
        >
          <span className={`${styles.annualMax} dn-num`} aria-hidden="true">
            {formatCount(maxValue)}
          </span>
          <div className={styles.annualPlot}>
            <svg
              className={styles.annualSvg}
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              role="img"
              aria-label={`${firstYear}년부터 ${lastYear}년까지 연간 개업·폐업 추이 선 그래프`}
            >
              <line
                x1={0}
                y1={0}
                x2={100}
                y2={0}
                stroke="var(--divider)"
                strokeWidth={1}
                strokeDasharray="2 2"
                vectorEffect="non-scaling-stroke"
              />
              <line
                x1={0}
                y1={50}
                x2={100}
                y2={50}
                stroke="var(--divider)"
                strokeWidth={1}
                strokeDasharray="2 2"
                vectorEffect="non-scaling-stroke"
              />
              <line
                x1={0}
                y1={100}
                x2={100}
                y2={100}
                stroke="var(--divider)"
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
              {fills.map((f, i) => (
                <polygon
                  key={i}
                  points={f.points}
                  fill={f.isOpen ? "var(--open-ink)" : "var(--close-ink)"}
                  fillOpacity={0.14}
                />
              ))}
              <polyline
                points={openPts}
                fill="none"
                stroke="var(--open-ink)"
                strokeWidth={1.75}
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
              <polyline
                points={closePts}
                fill="none"
                stroke="var(--close-ink)"
                strokeWidth={1.75}
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            {hoverIdx !== null && (
              <>
                <span
                  className={styles.annualGuide}
                  style={{ left: `${xOf(activeIdx)}%` }}
                  aria-hidden="true"
                />
                <i
                  className={`${styles.annualDot} ${styles.annualDotOpen}`}
                  style={{ left: `${xOf(activeIdx)}%`, top: `${yOf(active.open)}%` }}
                  aria-hidden="true"
                />
                <i
                  className={`${styles.annualDot} ${styles.annualDotClose}`}
                  style={{ left: `${xOf(activeIdx)}%`, top: `${yOf(active.close)}%` }}
                  aria-hidden="true"
                />
              </>
            )}
          </div>
        </div>
        <div className={`${styles.annualAxis} dn-num`} aria-hidden="true">
          {axisYears.map((y) => (
            <span key={y}>{y}</span>
          ))}
        </div>
        {partial && (
          <p className={`${styles.annualPartial} dn-num`}>
            {partial.year}년 1~{partial.months}월 누적 · 개업 {formatCount(partial.open)} · 폐업{" "}
            {formatCount(partial.close)} ({formatDelta(partial.open - partial.close)})
          </p>
        )}
      </div>
    </section>
  );
}

function PosRow({
  label,
  value,
  me,
  gu,
  regionName,
}: {
  label: string;
  value: string | null;
  me: number | null;
  gu: number | null;
  regionName: string;
}) {
  const tipText =
    me !== null
      ? `${regionName} 동 가운데 ${me >= 50 ? `상위 ${Math.max(1, 100 - me)}` : `하위 ${Math.max(1, me)}`}%`
      : undefined;
  return (
    <div className={styles.posRow}>
      <span>{label}</span>
      <span className={styles.posTrack} data-tip={tipText}>
        {gu !== null && <i className={styles.posGu} style={{ left: `${gu}%` }} />}
        {me !== null && <i className={styles.posMe} style={{ left: `${me}%` }} />}
      </span>
      <b className={value === null ? styles.na : undefined}>{value ?? "표본 적음"}</b>
    </div>
  );
}

function LineChart({
  xs,
  ys,
  refYs,
  min = 0,
  max,
  dots = [],
  labels = [],
  formatLabel,
  tipFor,
  ticks,
  compact = false,
}: {
  xs: number[];
  ys: number[];
  refYs?: number[];
  min?: number;
  max: number;
  dots?: number[];
  labels?: number[];
  formatLabel?: (v: number) => string;
  tipFor?: (i: number) => string;
  ticks?: string[];
  compact?: boolean;
}) {
  const spanX = Math.max(1e-6, xs[xs.length - 1]! - xs[0]!);
  const spanY = Math.max(1e-6, max - min);
  const px = (i: number) => ((xs[i]! - xs[0]!) / spanX) * 100;
  const py = (v: number) => 100 - ((v - min) / spanY) * 100;
  const pts = (arr: number[]) => arr.map((v, i) => `${px(i).toFixed(1)},${py(v).toFixed(1)}`).join(" ");

  return (
    <>
      <div className={`${styles.lineBox}${compact ? ` ${styles.lineBoxCompact}` : ""}`}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {min === 0 && <polygon className={styles.lineArea} points={`0,100 ${pts(ys)} 100,100`} />}
          {refYs && <polyline className={styles.lineRef} points={pts(refYs)} />}
          <polyline className={styles.linePath} points={pts(ys)} />
        </svg>
        {dots.map((i) => (
          <i
            key={`d-${i}`}
            className={styles.lineDot}
            style={{ left: `${px(i)}%`, top: `${py(ys[i]!)}%` }}
            data-tip={tipFor?.(i)}
          />
        ))}
        {labels.map((i) => (
          <span
            key={`l-${i}`}
            className={`${styles.lineLabel}${i === ys.length - 1 ? ` ${styles.lineLabelEnd}` : ""}`}
            style={{ left: `${px(i)}%`, top: `${py(ys[i]!)}%` }}
          >
            {formatLabel ? formatLabel(ys[i]!) : ys[i]}
          </span>
        ))}
      </div>
      {ticks && (
        <div className={`${styles.lineTicks} dn-num`}>
          {ticks.map((t, i) => (
            <span key={t} style={{ left: `${px(i)}%` }}>
              {t}
            </span>
          ))}
        </div>
      )}
    </>
  );
}

function RefCols({
  me,
  refVals,
  labels,
  regionName,
  isAge = false,
}: {
  me: number[];
  refVals: number[] | null;
  labels: string[];
  regionName: string;
  isAge?: boolean;
}) {
  const max = Math.max(1, ...me, ...(refVals ?? []));
  return (
    <div>
      <div className={styles.refcols}>
        {me.map((v, i) => {
          const r = refVals ? (refVals[i] ?? 0) : null;
          const lbl = isAge && i < 10 ? `${labels[i]}대` : labels[i];
          return (
            <span
              key={labels[i]}
              data-tip={
                r !== null
                  ? `${lbl} ${v.toFixed(1)}% · ${regionName} ${r.toFixed(1)}%`
                  : `${lbl} ${v.toFixed(1)}%`
              }
            >
              <i style={{ height: `${(v / max) * 100}%` }} />
              {r !== null && <u style={{ bottom: `${(r / max) * 100}%` }} />}
            </span>
          );
        })}
      </div>
      <div className={`${styles.atRow} dn-num`}>
        {labels.map((a) => (
          <span key={a}>{a}</span>
        ))}
      </div>
    </div>
  );
}

/* ---------- Tab: 순위 (하위 시군구 · 행정동 · 역 · 상권) ---------- */
const RANK_SUB_LABELS: Record<RankSubTab, string> = {
  area: "시군구",
  dong: "행정동",
  station: "역",
  market: "상권",
};

const CHILD_SORTS: ChildSortKey[] = ["점포", "순증", "생존율"];

function childSortVal(item: ChildRankItem, key: ChildSortKey): number | null {
  switch (key) {
    case "점포":
      return item.active;
    case "순증":
      return item.net12m;
    case "생존율":
      return item.survival3;
  }
}

function ScopeRankTab({
  report,
  availableSubs,
  activeSub,
  onSubChange,
  sortKey,
  onSortChange,
  showAll,
  onToggleShowAll,
  onPickArea,
  onPickDong,
}: {
  report: DongReportModel;
  availableSubs: RankSubTab[];
  activeSub: RankSubTab;
  onSubChange: (sub: RankSubTab) => void;
  sortKey: ChildSortKey;
  onSortChange: (key: ChildSortKey) => void;
  showAll: boolean;
  onToggleShowAll: () => void;
  onPickArea?: (code: string) => void;
  onPickDong?: (code: string) => void;
}) {
  const rawItems = activeSub === "area" ? report.childAreas : report.childDongs;

  const sorted = useMemo(() => {
    return [...rawItems].sort((a, b) => {
      const av = childSortVal(a, sortKey);
      const bv = childSortVal(b, sortKey);
      if (av === null && bv === null) return b.active - a.active;
      if (av === null) return 1;
      if (bv === null) return -1;
      return bv - av || b.active - a.active;
    });
  }, [rawItems, sortKey]);

  const isNet = sortKey === "순증";
  const maxVal = useMemo(() => {
    if (isNet) return Math.max(1, ...sorted.map((c) => Math.max(c.open12m, c.close12m)));
    return Math.max(1, ...sorted.map((c) => childSortVal(c, sortKey) ?? 0));
  }, [sorted, sortKey, isNet]);

  const visible = showAll ? sorted : sorted.slice(0, 15);

  return (
    <section className={styles.sec}>
      {availableSubs.length > 1 && (
        <div ref={slidingIndicator} className="dn-seg is-full" role="tablist" aria-label="순위 종류">
          {availableSubs.map((sub) => (
            <button
              key={sub}
              type="button"
              role="tab"
              aria-selected={activeSub === sub}
              onClick={() => onSubChange(sub)}
            >
              {RANK_SUB_LABELS[sub]}
            </button>
          ))}
        </div>
      )}

      <div className={styles.secHead}>
        <span>
          {activeSub === "area" ? `${report.name} 시군구` : `${report.name} 행정동`}
        </span>
        <small className="dn-num">누르면 상세 보기 · {sorted.length}곳</small>
      </div>
          <div ref={slidingIndicator} className="dn-seg is-full" role="group" aria-label="정렬 지표">
            {CHILD_SORTS.map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={sortKey === k}
                onClick={() => onSortChange(k)}
              >
                {k}
              </button>
            ))}
          </div>
          <div className={styles.meas}>
            {visible.map((item) => {
              const v = childSortVal(item, sortKey);
              return (
                <button
                  key={item.code}
                  type="button"
                  data-rank-row
                  data-tip={`${item.sub ? `${item.sub} ` : ""}${item.name} · 점포 ${formatCount(item.active)}개 · 1년 개업 ${formatCount(item.open12m)} / 폐업 ${formatCount(item.close12m)}`}
                  onClick={() => {
                    if (item.kind === "area") onPickArea?.(item.code);
                    else onPickDong?.(item.code);
                  }}
                >
                  <span className={styles.measNm}>
                    {item.name}
                    {item.sub && <small>{item.sub}</small>}
                  </span>
                  {isNet ? (
                    <span className={styles.measNet} aria-hidden="true">
                      <span>
                        {item.close12m > 0 && (
                          <i
                            className={styles.measNetClose}
                            style={{ width: `${(item.close12m / maxVal) * 100}%` }}
                          />
                        )}
                      </span>
                      <span>
                        {item.open12m > 0 && (
                          <i
                            className={styles.measNetOpen}
                            style={{ width: `${(item.open12m / maxVal) * 100}%` }}
                          />
                        )}
                      </span>
                    </span>
                  ) : (
                    <span className={styles.measTr} aria-hidden="true">
                      {v !== null && v > 0 && (
                        <i style={{ width: `${Math.min(100, (v / maxVal) * 100)}%` }} />
                      )}
                    </span>
                  )}
                  <span className={v === null ? styles.measValNa : styles.measVal}>
                    {v === null
                      ? "표본 적음"
                      : isNet
                        ? formatDelta(v)
                        : sortKey === "생존율"
                          ? `${Math.round(v)}%`
                          : formatCount(v)}
                  </span>
                </button>
              );
            })}
          </div>
          {sorted.length > 15 && (
            <button type="button" className="dn-btn" onClick={onToggleShowAll}>
              {showAll ? "상위 15곳만 보기" : `전체 ${sorted.length}곳 보기`}
            </button>
          )}
    </section>
  );
}

function RentRow({
  label,
  rent,
  vac,
  maxRent,
  maxVac,
}: {
  label: string;
  rent: number | null;
  vac: number | null;
  maxRent: number;
  maxVac: number;
}) {
  return (
    <>
      <span>{label}</span>
      <span>
        <b>{rent !== null ? formatCount(rent) : "—"}</b>
        {rent !== null && <i style={{ width: `${(rent / maxRent) * 100}%` }} />}
      </span>
      <span>
        <b>{vac !== null ? `${vac.toFixed(1)}%` : "—"}</b>
        {vac !== null && <i style={{ width: `${(vac / maxVac) * 100}%` }} />}
      </span>
    </>
  );
}

function FacItem({
  icon: Icon,
  label,
  count,
  names,
}: {
  icon: typeof School;
  label: string;
  count: number;
  names: string[];
}) {
  const tip =
    names.length > 0
      ? names.length > 1
        ? `${names[0]} 외 ${names.length - 1}곳`
        : names[0]
      : undefined;
  return (
    <div className={count === 0 ? styles.facNone : undefined} data-tip={tip}>
      <Icon aria-hidden="true" />
      <b>{formatCount(count)}</b>
      {label}
    </div>
  );
}

function CmpRow({
  label,
  me,
  gu,
  reg,
  hideGu = false,
  hideReg = false,
}: {
  label: string;
  me: string;
  gu: string;
  reg: string;
  hideGu?: boolean;
  hideReg?: boolean;
}) {
  return (
    <tr>
      <th scope="row">{label}</th>
      <td>{me}</td>
      {!hideGu && <td>{gu}</td>}
      {!hideReg && <td>{reg}</td>}
    </tr>
  );
}

function MoreFold({ table, info }: { table: ReactNode; info: string }) {
  const [open, setOpen] = useState<"table" | "info" | null>(null);
  return (
    <div className={styles.more}>
      <div className={styles.moreActs}>
        <button
          type="button"
          aria-expanded={open === "table"}
          onClick={() => setOpen((v) => (v === "table" ? null : "table"))}
        >
          표로 보기
        </button>
        <button
          type="button"
          aria-expanded={open === "info"}
          onClick={() => setOpen((v) => (v === "info" ? null : "info"))}
        >
          <Info size={13} aria-hidden="true" />
          자료 안내
        </button>
      </div>
      {open === "table" && <div>{table}</div>}
      {open === "info" && <p className={styles.moreNote}>{info}</p>}
    </div>
  );
}
import { EmptyState } from "../../ui/States";
