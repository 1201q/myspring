import { useEffect, useMemo, useState } from "react";
import { Check, FileBarChart2, Link2, MapPin, TrainFront, X } from "lucide-react";
import { formatCount, formatDate, formatDelta } from "../../lib/format";
import { MiniBars, SplitBar } from "../../ui/parts";
import { formatMonth } from "../playback/playbackSeries";
import type { DongDetail } from "./dongStatistics";
import type { DongInfraSummary } from "./useDongInfraSummary";
import type { DongSemasSummary } from "./semasStores";
import type { DongEconomyContext } from "./useDongEconomyContext";
import { MIN_DENSITY_POPULATION, MIN_SURVIVAL_COHORT, MIN_TURNOVER_ACTIVE } from "./permitMetrics";
import type { DongReportCategoryRow, DongReportModel } from "./dongReport";
import styles from "./DongReportDrawer.module.css";

type SortKey = "active" | "survival3" | "turnover" | "net12m" | "tenure";

const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: "active", label: "점포 수" },
  { key: "survival3", label: "3년 생존율" },
  { key: "turnover", label: "회전율" },
  { key: "net12m", label: "1년 순증" },
  { key: "tenure", label: "평균 업력" },
];

const HOUSEHOLD_SIZE_LABELS = ["1인", "2인", "3인", "4인", "5인+"] as const;

function formatSignedDiff(
  value: number | null,
  bench: number | null,
  unit: string,
  digits = 1,
): { text: string; tone: "up" | "down" | "neutral" } | null {
  if (value === null || bench === null) return null;
  const diff = value - bench;
  const rounded = Number(diff.toFixed(digits));
  if (rounded === 0) return { text: `±0${unit}`, tone: "neutral" };
  return {
    text: `${rounded > 0 ? "+" : "−"}${Math.abs(rounded).toFixed(digits)}${unit}`,
    tone: rounded > 0 ? "up" : "down",
  };
}

function compareRowValue(row: DongReportCategoryRow, key: SortKey): number | null {
  switch (key) {
    case "active":
      return row.active;
    case "survival3":
      return row.survival3;
    case "turnover":
      return row.turnoverRate;
    case "net12m":
      return row.active > 0 || row.open12m + row.close12m > 0 ? row.net12m : null;
    case "tenure":
      return row.avgTenureYears;
  }
}

export default function DongReportDrawer({
  report,
  loading,
  error,
  detail,
  currentMonth,
  period,
  selectedCategory,
  onSelectCategory,
  onFocusDong,
  onClose,
  semas,
  semasLoading,
  economy,
  economyLoading,
  infra,
  infraLoading,
}: {
  report: DongReportModel | null;
  loading: boolean;
  error?: string;
  detail: DongDetail | null;
  currentMonth: number;
  period: string;
  selectedCategory: string;
  onSelectCategory: (categoryId: string) => void;
  onFocusDong: () => void;
  onClose: () => void;
  semas: DongSemasSummary | null;
  semasLoading: boolean;
  economy: DongEconomyContext | null;
  economyLoading: boolean;
  infra: DongInfraSummary | null;
  infraLoading: boolean;
}) {
  const [sortKey, setSortKey] = useState<SortKey>("active");
  const [showAllCats, setShowAllCats] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* Clipboard permission denied: ignore gracefully */
    }
  };

  const sortedCategories = useMemo(() => {
    if (!report) return { main: [] as DongReportCategoryRow[], other: [] as DongReportCategoryRow[] };
    const main = report.categories
      .filter((c) => !c.excludeFromRank && (c.active > 0 || c.open12m + c.close12m > 0))
      .sort((a, b) => {
        const av = compareRowValue(a, sortKey);
        const bv = compareRowValue(b, sortKey);
        if (av === null && bv === null) return b.active - a.active;
        if (av === null) return 1;
        if (bv === null) return -1;
        return bv - av || b.active - a.active;
      });
    const other = report.categories.filter((c) => c.excludeFromRank && c.active > 0);
    return { main, other };
  }, [report, sortKey]);

  const visibleMainCats = showAllCats ? sortedCategories.main : sortedCategories.main.slice(0, 10);

  return (
    <>
      <div className={styles.backdrop} aria-hidden="true" onClick={onClose} />
      <aside
        className={styles.drawer}
        role="dialog"
        aria-modal="true"
        aria-label={report ? `${report.name} 상권 리포트` : "행정동 상권 리포트"}
      >
        <header className={styles.header}>
          <div className={styles.headerTop}>
            <div className={styles.titleGroup}>
              <span className={styles.eyebrow}>
                <FileBarChart2 aria-hidden="true" />
                행정동 상권 리포트
              </span>
              <h2 className={styles.title}>
                {report ? (
                  <>
                    {report.name}
                    <small>{report.districtName}</small>
                  </>
                ) : (
                  "불러오는 중…"
                )}
              </h2>
            </div>
            <button
              type="button"
              className="dn-iconbtn"
              aria-label="리포트 닫기"
              onClick={onClose}
            >
              <X aria-hidden="true" />
            </button>
          </div>

          {report && (
            <>
              <div className={styles.actions}>
                <button
                  type="button"
                  className={`${styles.actionBtn}${copied ? ` ${styles.actionBtnActive}` : ""}`}
                  onClick={handleCopyLink}
                >
                  {copied ? <Check aria-hidden="true" /> : <Link2 aria-hidden="true" />}
                  {copied ? "링크 복사됨" : "공유 링크 복사"}
                </button>
                <button type="button" className={styles.actionBtn} onClick={onFocusDong}>
                  <MapPin aria-hidden="true" />
                  지도에서 보기
                </button>
              </div>
              <div className={styles.scopeBar}>
                <span>
                  분석 범위: <b>{report.scopeLabel}</b> · 원장 {formatDate(report.asOf)}
                </span>
                {selectedCategory && (
                  <button
                    type="button"
                    className={styles.scopeReset}
                    onClick={() => onSelectCategory("")}
                  >
                    전체 업종 보기
                  </button>
                )}
              </div>
            </>
          )}
        </header>

        <div className={styles.body}>
          {error ? (
            <div className={styles.loadingBox} role="alert">
              {error}
            </div>
          ) : loading || !report ? (
            <div className={styles.loadingBox}>행정동 상권 지표를 집계하는 중…</div>
          ) : (
            <>
              {/* 1. Core KPIs + District / Region Benchmarks */}
              <section className={styles.section}>
                <div className={styles.sectionHead}>
                  <h3>핵심 지표 · 주변 비교</h3>
                  <span>
                    {report.district.label} · {report.region.label} 평균 대비
                  </span>
                </div>
                <div className={styles.kpiGrid}>
                  {/* Active Stock & Density */}
                  <div className={styles.kpiCard}>
                    <div className={styles.kpiTop}>
                      <span>{report.scopeId ? "인허가 영업 점포" : "인허가 영업 점포 (15업종)"}</span>
                      {report.ranks.activeInDistrict && (
                        <span className={`${styles.kpiRank} dn-num`}>
                          구 {report.ranks.activeInDistrict.at}위/{report.ranks.activeInDistrict.of}
                          {report.ranks.activeInRegion
                            ? ` · ${report.region.label} ${report.ranks.activeInRegion.at}위`
                            : ""}
                        </span>
                      )}
                    </div>
                    <div className={`${styles.kpiValue} dn-num`}>
                      {formatCount(report.summary.active)}
                      <small>개</small>
                    </div>
                    <div className={`${styles.kpiSub} dn-num`}>
                      인구 천명당{" "}
                      {report.densityPer1000 === null
                        ? "자료 없음"
                        : `${report.densityPer1000.toFixed(1)}개`}
                      {report.population !== null && report.population < MIN_DENSITY_POPULATION
                        ? " (인구 적음)"
                        : ""}
                    </div>
                    <div className={`${styles.kpiBench} dn-num`}>
                      <BenchLine
                        label={`${report.district.label} 천명당`}
                        value={
                          report.district.densityPer1000 !== null
                            ? `${report.district.densityPer1000.toFixed(1)}개`
                            : "—"
                        }
                        diff={formatSignedDiff(
                          report.population !== null && report.population >= MIN_DENSITY_POPULATION
                            ? report.densityPer1000
                            : null,
                          report.district.densityPer1000,
                          "",
                        )}
                      />
                      <BenchLine
                        label={`${report.region.label} 천명당`}
                        value={
                          report.region.densityPer1000 !== null
                            ? `${report.region.densityPer1000.toFixed(1)}개`
                            : "—"
                        }
                        diff={formatSignedDiff(
                          report.population !== null && report.population >= MIN_DENSITY_POPULATION
                            ? report.densityPer1000
                            : null,
                          report.region.densityPer1000,
                          "",
                        )}
                      />
                    </div>
                  </div>

                  {/* Annual Turnover */}
                  <div className={styles.kpiCard}>
                    <div className={styles.kpiTop}>
                      <span>연간 회전율 (12개월)</span>
                    </div>
                    <div className={`${styles.kpiValue} dn-num`}>
                      {report.summary.active >= MIN_TURNOVER_ACTIVE &&
                      report.summary.turnoverRate !== null
                        ? `${report.summary.turnoverRate.toFixed(1)}%`
                        : "표본 적음"}
                    </div>
                    <div className={`${styles.kpiSub} dn-num`}>
                      개업 {formatCount(report.summary.open12m)} · 폐업{" "}
                      {formatCount(report.summary.close12m)} (순증{" "}
                      {formatDelta(report.summary.open12m - report.summary.close12m)})
                    </div>
                    <div className={`${styles.kpiBench} dn-num`}>
                      <BenchLine
                        label={`${report.district.label} 평균`}
                        value={
                          report.district.turnoverRate !== null
                            ? `${report.district.turnoverRate.toFixed(1)}%`
                            : "—"
                        }
                        diff={formatSignedDiff(
                          report.summary.active >= MIN_TURNOVER_ACTIVE
                            ? report.summary.turnoverRate
                            : null,
                          report.district.turnoverRate,
                          "%p",
                        )}
                        neutral
                      />
                      <BenchLine
                        label={`${report.region.label} 평균`}
                        value={
                          report.region.turnoverRate !== null
                            ? `${report.region.turnoverRate.toFixed(1)}%`
                            : "—"
                        }
                        diff={formatSignedDiff(
                          report.summary.active >= MIN_TURNOVER_ACTIVE
                            ? report.summary.turnoverRate
                            : null,
                          report.region.turnoverRate,
                          "%p",
                        )}
                        neutral
                      />
                    </div>
                  </div>

                  {/* 3-year Survival */}
                  <div className={styles.kpiCard}>
                    <div className={styles.kpiTop}>
                      <span>3년 생존율</span>
                      {report.ranks.survival3InDistrict && (
                        <span className={`${styles.kpiRank} dn-num`}>
                          구 {report.ranks.survival3InDistrict.at}위/
                          {report.ranks.survival3InDistrict.of}
                        </span>
                      )}
                    </div>
                    <div className={`${styles.kpiValue} dn-num`}>
                      {report.summary.c3 >= MIN_SURVIVAL_COHORT && report.summary.survival3 !== null
                        ? `${report.summary.survival3.toFixed(1)}%`
                        : "표본 적음"}
                    </div>
                    <div className={`${styles.kpiSub} dn-num`}>
                      1년{" "}
                      {report.summary.c1 >= MIN_SURVIVAL_COHORT && report.summary.survival1 !== null
                        ? `${report.summary.survival1.toFixed(0)}%`
                        : "—"}{" "}
                      · 5년{" "}
                      {report.summary.c5 >= MIN_SURVIVAL_COHORT && report.summary.survival5 !== null
                        ? `${report.summary.survival5.toFixed(0)}%`
                        : "—"}
                    </div>
                    <div className={`${styles.kpiBench} dn-num`}>
                      <BenchLine
                        label={`${report.district.label} 평균`}
                        value={
                          report.district.survival3 !== null
                            ? `${report.district.survival3.toFixed(1)}%`
                            : "—"
                        }
                        diff={formatSignedDiff(
                          report.summary.c3 >= MIN_SURVIVAL_COHORT
                            ? report.summary.survival3
                            : null,
                          report.district.survival3,
                          "%p",
                        )}
                      />
                      <BenchLine
                        label={`${report.region.label} 평균`}
                        value={
                          report.region.survival3 !== null
                            ? `${report.region.survival3.toFixed(1)}%`
                            : "—"
                        }
                        diff={formatSignedDiff(
                          report.summary.c3 >= MIN_SURVIVAL_COHORT
                            ? report.summary.survival3
                            : null,
                          report.region.survival3,
                          "%p",
                        )}
                      />
                    </div>
                  </div>

                  {/* Average Tenure */}
                  <div className={styles.kpiCard}>
                    <div className={styles.kpiTop}>
                      <span>영업 점포 평균 업력</span>
                    </div>
                    <div className={`${styles.kpiValue} dn-num`}>
                      {report.summary.avgTenureYears !== null ? (
                        <>
                          {report.summary.avgTenureYears.toFixed(1)}
                          <small>년</small>
                        </>
                      ) : (
                        "자료 없음"
                      )}
                    </div>
                    <div className={`${styles.kpiSub} dn-num`}>
                      한시·단기(≤45일) {formatCount(report.summary.temp12m)}건 제외
                    </div>
                    <div className={`${styles.kpiBench} dn-num`}>
                      <BenchLine
                        label={`${report.district.label} 평균`}
                        value={
                          report.district.avgTenureYears !== null
                            ? `${report.district.avgTenureYears.toFixed(1)}년`
                            : "—"
                        }
                        diff={formatSignedDiff(
                          report.summary.avgTenureYears,
                          report.district.avgTenureYears,
                          "년",
                        )}
                      />
                      <BenchLine
                        label={`${report.region.label} 평균`}
                        value={
                          report.region.avgTenureYears !== null
                            ? `${report.region.avgTenureYears.toFixed(1)}년`
                            : "—"
                        }
                        diff={formatSignedDiff(
                          report.summary.avgTenureYears,
                          report.region.avgTenureYears,
                          "년",
                        )}
                      />
                    </div>
                  </div>
                </div>
              </section>

              {/* 2. 23 Display Categories Table */}
              <section className={styles.section}>
                <div className={styles.sectionHead}>
                  <h3>업종별 구성 · 생존율</h3>
                  <span>행 클릭 시 지도 필터 연동</span>
                </div>
                <div className={styles.sortChips} role="group" aria-label="업종 정렬 기준">
                  {SORT_OPTIONS.map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      className={styles.sortChip}
                      aria-pressed={sortKey === opt.key}
                      onClick={() => setSortKey(opt.key)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <div className={styles.tableWrap}>
                  <table className={`${styles.catTable} dn-num`}>
                    <thead>
                      <tr>
                        <th>업종</th>
                        <th>영업</th>
                        <th>1년 순증</th>
                        <th>회전율</th>
                        <th>3년 생존</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleMainCats.map((row) => {
                        const active = selectedCategory === row.id;
                        return (
                          <tr
                            key={row.id}
                            className={`${styles.catRow}${active ? ` ${styles.catRowActive}` : ""}`}
                            onClick={() => onSelectCategory(active ? "" : row.id)}
                          >
                            <td>
                              <div className={styles.catNameWrap}>
                                <span>{row.name}</span>
                                <span className={styles.catShareTrack} aria-hidden="true">
                                  <i
                                    className={styles.catShareFill}
                                    style={{ width: `${Math.min(100, Math.max(2, row.share))}%` }}
                                  />
                                </span>
                              </div>
                            </td>
                            <td>
                              {formatCount(row.active)}
                              <small style={{ color: "var(--ink-subtle)", marginLeft: 4 }}>
                                ({row.share >= 1 ? `${row.share.toFixed(0)}%` : "<1%"})
                              </small>
                            </td>
                            <td
                              style={{
                                color:
                                  row.net12m > 0
                                    ? "var(--open-ink)"
                                    : row.net12m < 0
                                      ? "var(--close-ink)"
                                      : undefined,
                              }}
                            >
                              {formatDelta(row.net12m)}
                            </td>
                            <td>
                              {row.turnoverRate !== null ? `${row.turnoverRate.toFixed(0)}%` : "—"}
                            </td>
                            <td>
                              {row.survival3 !== null ? `${row.survival3.toFixed(0)}%` : "—"}
                            </td>
                          </tr>
                        );
                      })}
                      {showAllCats &&
                        sortedCategories.other.map((row) => {
                          const active = selectedCategory === row.id;
                          return (
                            <tr
                              key={row.id}
                              className={`${styles.catRow} ${styles.catRowMuted}${active ? ` ${styles.catRowActive}` : ""}`}
                              onClick={() => onSelectCategory(active ? "" : row.id)}
                            >
                              <td>{row.name}</td>
                              <td>{formatCount(row.active)}</td>
                              <td>{formatDelta(row.net12m)}</td>
                              <td>
                                {row.turnoverRate !== null
                                  ? `${row.turnoverRate.toFixed(0)}%`
                                  : "—"}
                              </td>
                              <td>
                                {row.survival3 !== null ? `${row.survival3.toFixed(0)}%` : "—"}
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                  {(sortedCategories.main.length > 10 || sortedCategories.other.length > 0) && (
                    <button
                      type="button"
                      className={styles.moreBtn}
                      onClick={() => setShowAllCats((v) => !v)}
                    >
                      {showAllCats
                        ? "상위 10개만 보기"
                        : `전체 업종 펼치기 (${sortedCategories.main.length + sortedCategories.other.length}개)`}
                    </button>
                  )}
                </div>
              </section>

              {/* 2.5 SEMAS All-Store Snapshot (including non-permitted sectors) */}
              <SemasSection
                semas={semas}
                loading={semasLoading}
                permitTotalActive={report.categories.reduce((sum, c) => sum + c.active, 0)}
              />

              {/* 3. Recent 12-Month Flow (explicitly tied to playback timeline month) */}
              {detail && detail.months.length > 0 && (
                <section className={styles.section}>
                  <div className={styles.sectionHead}>
                    <h3>선택 재생 시점 {detail.months.length}개월 개폐업 흐름</h3>
                    <span className="dn-num">
                      {formatMonth(currentMonth - detail.months.length + 1)} –{" "}
                      {formatMonth(currentMonth)} (재생 {period})
                    </span>
                  </div>
                  <div className={styles.panelBox}>
                    <SplitBar
                      open={detail.months.reduce((s, m) => s + m[0], 0)}
                      close={detail.months.reduce((s, m) => s + m[1], 0)}
                    />
                    <div>
                      <MiniBars data={detail.months} height={46} />
                      <div className="dn-mini-at dn-num">
                        <span>{formatMonth(currentMonth - detail.months.length + 1)}</span>
                        {detail.months.length > 1 && <span>{formatMonth(currentMonth)}</span>}
                      </div>
                    </div>
                  </div>
                </section>
              )}

              {/* 3.5 SGIS Job Ratio & Commercial Rent/Vacancy */}
              <EconomySection economy={economy} loading={economyLoading} />

              {/* 4. Demographics */}
              {report.demographics && (
                <DemographicsSection demo={report.demographics} regionLabel={report.region.label} />
              )}

              {/* 5. Infrastructure */}
              <section className={styles.section}>
                <div className={styles.sectionHead}>
                  <h3>동네 인프라 · 교통</h3>
                  <span>동 경계 내 시설 · 인접 지하철역</span>
                </div>
                {infraLoading ? (
                  <p className={styles.kpiSub}>주변 교통·생활 인프라를 집계하는 중…</p>
                ) : infra ? (
                  <>
                    {infra.stations.length > 0 && (
                      <div className={styles.stationPills}>
                        {infra.stations.slice(0, 8).map((s) => (
                          <span key={s.name} className={styles.stationPill}>
                            <TrainFront size={12} aria-hidden="true" />
                            <b>{s.name}</b>
                            <small>
                              {s.lines.slice(0, 2).join("·")}
                              {s.lines.length > 2 ? ` 외 ${s.lines.length - 2}` : ""}
                              {!s.inDong ? " · 인접" : ""}
                            </small>
                          </span>
                        ))}
                      </div>
                    )}
                    <div className={styles.infraGrid}>
                      <InfraCard label="학교" count={infra.schools} names={infra.schoolNames} />
                      <InfraCard
                        label="종합병원"
                        count={infra.hospitals}
                        names={infra.hospitalNames}
                      />
                      <InfraCard label="전통시장" count={infra.markets} names={infra.marketNames} />
                      <InfraCard label="문화시설" count={infra.culture} names={infra.cultureNames} />
                    </div>
                  </>
                ) : null}
              </section>

              <footer className={styles.footNote}>
                <span>
                  인허가 원장: 행정안전부 LOCALDATA ({formatDate(report.asOf)} 기준) · 당일 폐업 및
                  1~45일 한시·단기 기록 제외 · 소비자 업태 재분류 기준(원천 인허가 종류별 공식
                  건수와 다를 수 있음).
                </span>
                {report.demographics && (
                  <span>
                    배후 수요: 행정안전부 주민등록 인구통계 ({report.demographics.month} 기준).
                  </span>
                )}
                {semas && (
                  <span>
                    전체 상가 스냅샷: 소상공인시장진흥공단 상가(상권)정보 ({semas.asOfMonth} 분기
                    기준) · 인허가 시계열과 별도 집계(합산 금지).
                  </span>
                )}
                {economy?.sgis && (
                  <span>
                    직주비·종사자: 통계청 SGIS 센서스 ({economy.sgis.year}년) · 상가 임대료·공실률:
                    한국부동산원 주요 상권 조사 (2026.2Q).
                  </span>
                )}
              </footer>
            </>
          )}
        </div>
      </aside>
    </>
  );
}

function BenchLine({
  label,
  value,
  diff,
  neutral = false,
}: {
  label: string;
  value: string;
  diff: { text: string; tone: "up" | "down" | "neutral" } | null;
  neutral?: boolean;
}) {
  return (
    <div className={styles.benchRow}>
      <span>
        {label} {value}
      </span>
      {diff && (
        <span
          className={
            neutral || diff.tone === "neutral"
              ? styles.benchNeutral
              : diff.tone === "up"
                ? styles.benchUp
                : styles.benchDown
          }
        >
          {diff.text}
        </span>
      )}
    </div>
  );
}

function DemographicsSection({
  demo,
  regionLabel,
}: {
  demo: NonNullable<DongReportModel["demographics"]>;
  regionLabel: string;
}) {
  const peakAge = demo.ages ? demo.ages.indexOf(Math.max(...demo.ages)) : -1;
  const peakSize = demo.householdSizes
    ? demo.householdSizes.indexOf(Math.max(...demo.householdSizes))
    : -1;
  const singleDiff = formatSignedDiff(demo.singleShare, demo.regionSingleShare, "%p");
  const youngDiff = formatSignedDiff(demo.youngShare, demo.regionYoungShare, "%p");
  const seniorDiff = formatSignedDiff(demo.seniorShare, demo.regionSeniorShare, "%p");

  return (
    <section className={styles.section}>
      <div className={styles.sectionHead}>
        <h3>배후 수요 · 인구 구조</h3>
        <span className="dn-num">
          {demo.month} · {formatCount(demo.population)}명
          {demo.change !== null ? ` (전월 ${formatDelta(demo.change)})` : ""}
        </span>
      </div>
      <div className={`${styles.demoCards} dn-num`}>
        <div className={styles.demoCard}>
          <label>1인세대</label>
          <strong>{demo.singleShare !== null ? `${demo.singleShare.toFixed(1)}%` : "—"}</strong>
          <span>
            {regionLabel} {singleDiff ? singleDiff.text : "—"}
          </span>
        </div>
        <div className={styles.demoCard}>
          <label>20~39세</label>
          <strong>{demo.youngShare !== null ? `${demo.youngShare.toFixed(1)}%` : "—"}</strong>
          <span>
            {regionLabel} {youngDiff ? youngDiff.text : "—"}
          </span>
        </div>
        <div className={styles.demoCard}>
          <label>60세 이상</label>
          <strong>{demo.seniorShare !== null ? `${demo.seniorShare.toFixed(1)}%` : "—"}</strong>
          <span>
            {regionLabel} {seniorDiff ? seniorDiff.text : "—"}
          </span>
        </div>
      </div>
      <div className={styles.panelBox}>
        <dl className="dn-kv dn-num">
          <dt>주민등록 인구</dt>
          <dd>{formatCount(demo.population)}명</dd>
          <dt>세대 수</dt>
          <dd>{demo.households !== null ? `${formatCount(demo.households)}세대` : "자료 없음"}</dd>
          <dt>세대당 인구</dt>
          <dd>{demo.peoplePerHousehold !== null ? `${demo.peoplePerHousehold.toFixed(2)}명` : "—"}</dd>
        </dl>
        {demo.ages && peakAge >= 0 && (
          <div>
            <p className="dn-sechead" style={{ marginBottom: 6 }}>
              연령 분포
              <small className="dn-num">
                최다 {peakAge === 10 ? "100세+" : `${peakAge * 10}대`}{" "}
                {demo.population ? Math.round((demo.ages[peakAge] / demo.population) * 100) : 0}%
              </small>
            </p>
            <div className="dn-agebars" role="img" aria-label="10세 단위 연령 분포">
              {demo.ages.map((count, i) => (
                <i
                  key={i}
                  className={i === peakAge ? "is-peak" : undefined}
                  style={{
                    height: `${Math.max(2, (count / Math.max(1, demo.ages![peakAge])) * 100)}%`,
                  }}
                />
              ))}
            </div>
            <div className="dn-mini-at dn-num">
              <span>0세</span>
              <span>50대</span>
              <span>100+</span>
            </div>
          </div>
        )}
        {demo.householdSizes && peakSize >= 0 && (
          <div>
            <p className="dn-sechead" style={{ marginBottom: 6 }}>
              세대원수 분포
              <small className="dn-num">
                최다 {HOUSEHOLD_SIZE_LABELS[peakSize]}{" "}
                {demo.households
                  ? Math.round((demo.householdSizes[peakSize] / demo.households) * 100)
                  : 0}
                %
              </small>
            </p>
            <div className="dn-agebars" role="img" aria-label="세대원수별 분포">
              {demo.householdSizes.map((count, i) => (
                <i
                  key={HOUSEHOLD_SIZE_LABELS[i]}
                  className={i === peakSize ? "is-peak" : undefined}
                  style={{
                    height: `${Math.max(
                      2,
                      (count / Math.max(1, demo.householdSizes![peakSize])) * 100,
                    )}%`,
                  }}
                />
              ))}
            </div>
            <div
              className="dn-mini-at dn-num"
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(5, 1fr)",
                textAlign: "center",
              }}
            >
              {HOUSEHOLD_SIZE_LABELS.map((label) => (
                <span key={label}>{label}</span>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function InfraCard({ label, count, names }: { label: string; count: number; names: string[] }) {
  return (
    <div className={styles.infraItem}>
      <div className={styles.infraItemTop}>
        <span>{label}</span>
        <b className="dn-num">{formatCount(count)}곳</b>
      </div>
      <div className={styles.infraNames} title={names.join(", ")}>
        {names.length > 0 ? names.join(", ") : "동 경계 내 없음"}
      </div>
    </div>
  );
}

const SEMAS_SEGMENT_COLORS = [
  "#3182f6",
  "#22c3a0",
  "#f59e0b",
  "#8b5cf6",
  "#ec4899",
  "#64748b",
] as const;

function SemasSection({
  semas,
  loading,
  permitTotalActive,
}: {
  semas: DongSemasSummary | null;
  loading: boolean;
  permitTotalActive: number;
}) {
  if (!loading && !semas) return null;

  const topMajors = semas ? semas.majors.filter((m) => m.count > 0).slice(0, 5) : [];
  const otherCount = semas
    ? semas.majors.slice(5).reduce((sum, m) => sum + m.count, 0)
    : 0;
  const segments = semas
    ? [
        ...topMajors.map((m, i) => ({
          id: m.id,
          name: m.name,
          count: m.count,
          share: m.share,
          color: SEMAS_SEGMENT_COLORS[i],
        })),
        ...(otherCount > 0
          ? [
              {
                id: "other",
                name: "기타",
                count: otherCount,
                share: semas.total > 0 ? (otherCount / semas.total) * 100 : 0,
                color: SEMAS_SEGMENT_COLORS[5],
              },
            ]
          : []),
      ]
    : [];

  return (
    <section className={styles.section}>
      <div className={styles.sectionHead}>
        <h3>전체 상가 스냅샷 (비인허가 포함)</h3>
        <span>{semas ? `소진공 ${semas.asOfMonth} 분기` : "불러오는 중…"}</span>
      </div>
      {loading || !semas ? (
        <p className={styles.kpiSub}>소진공 전국 상가 스냅샷을 불러오는 중…</p>
      ) : (
        <div className={styles.panelBox}>
          <p className={styles.semasExplain}>
            위 인허가 15업종(<b className="dn-num">{formatCount(permitTotalActive)}개</b>) 외에{" "}
            <b>의류·소매·학원·부동산</b> 등 비인허가 업종까지 집계한 동네 전체 상가 수입니다.
            조사 기준이 달라 인허가 수치와 직접 합산하지 않습니다.
          </p>
          <div className={styles.kpiTop}>
            <span>
              전체 영업 상가 <b className="dn-num" style={{ color: "var(--ink)", fontSize: 15, marginLeft: 4 }}>{formatCount(semas.total)}곳</b>
            </span>
            {semas.rankInDistrict && (
              <span className={`${styles.kpiRank} dn-num`}>
                구 {semas.rankInDistrict.at}위/{semas.rankInDistrict.of}
              </span>
            )}
          </div>
          <div className={`${styles.kpiBench} dn-num`} style={{ borderTop: 0, paddingTop: 0 }}>
            <BenchLine
              label={`인구 천명당 ${semas.densityPer1000 !== null ? `${semas.densityPer1000.toFixed(1)}곳` : "—"} · ${semas.districtLabel}`}
              value={
                semas.districtDensityPer1000 !== null
                  ? `${semas.districtDensityPer1000.toFixed(1)}`
                  : "—"
              }
              diff={formatSignedDiff(semas.densityPer1000, semas.districtDensityPer1000, "")}
            />
            <BenchLine
              label={`${semas.regionLabel} 평균 천명당`}
              value={
                semas.regionDensityPer1000 !== null
                  ? `${semas.regionDensityPer1000.toFixed(1)}곳`
                  : "—"
              }
              diff={formatSignedDiff(semas.densityPer1000, semas.regionDensityPer1000, "")}
            />
          </div>

          {segments.length > 0 && (
            <>
              <div className={styles.semasBar} role="img" aria-label="소진공 10대 업종 구성비">
                {segments.map((seg) => (
                  <div
                    key={seg.id}
                    className={styles.semasBarSeg}
                    style={{ width: `${seg.share}%`, background: seg.color }}
                    title={`${seg.name} ${formatCount(seg.count)}곳 (${seg.share.toFixed(1)}%)`}
                  />
                ))}
              </div>
              <div className={`${styles.semasLegend} dn-num`}>
                {segments.map((seg) => (
                  <span key={seg.id} className={styles.semasLegendItem}>
                    <i className={styles.semasDot} style={{ background: seg.color }} />
                    {seg.name} {seg.share.toFixed(0)}%
                  </span>
                ))}
              </div>
            </>
          )}

          <div>
            <p className="dn-sechead" style={{ marginBottom: 6 }}>
              비인허가 핵심 업종
              <small>의류·소매·학원·부동산 등</small>
            </p>
            <div className={`${styles.semasFocusGrid} dn-num`}>
              {semas.nonPermit.map((item) => (
                <div key={item.id} className={styles.semasFocusCard}>
                  <label>{item.name}</label>
                  <strong>{formatCount(item.count)}곳</strong>
                  <span>{item.share >= 0.5 ? `${item.share.toFixed(1)}%` : "<0.5%"}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function EconomySection({
  economy,
  loading,
}: {
  economy: DongEconomyContext | null;
  loading: boolean;
}) {
  if (!loading && !economy?.sgis && !economy?.rents.length) return null;

  return (
    <section className={styles.section}>
      <div className={styles.sectionHead}>
        <h3>상권 성격 · 임대료·공실률</h3>
        <span>
          {economy?.sgis ? `SGIS ${economy.sgis.year}년` : ""}
          {economy?.sgis && economy.rents.length ? " · " : ""}
          {economy?.rents.length ? "한국부동산원 2026.2Q" : ""}
        </span>
      </div>
      {loading || !economy ? (
        <p className={styles.kpiSub}>직주비와 상권 임대료를 조회하는 중…</p>
      ) : (
        <div className={styles.panelBox}>
          {economy.sgis && (
            <>
              <div className={styles.kpiTop}>
                <span>
                  직주비 (종사자 ÷ 거주인구){" "}
                  <b className="dn-num" style={{ color: "var(--ink)", fontSize: 15, marginLeft: 4 }}>
                    {economy.sgis.jobRatio !== null ? economy.sgis.jobRatio.toFixed(2) : "—"}
                  </b>
                </span>
                <span className={styles.kpiRank}>{economy.sgis.typeLabel}</span>
              </div>
              <dl className="dn-kv dn-num">
                <dt>총 종사자 수</dt>
                <dd>{formatCount(economy.sgis.workers)}명</dd>
                <dt>총 사업체 수</dt>
                <dd>{formatCount(economy.sgis.businesses)}개</dd>
              </dl>
            </>
          )}
          {economy.rents.length > 0 && (
            <>
              {economy.sgis && (
                <div style={{ height: 1, background: "var(--divider)", width: "100%" }} />
              )}
              <div>
                <p className="dn-sechead" style={{ marginBottom: 6 }}>
                  겹치는 주요 상권 임대료·공실률
                  <small>원/㎡ · 2026.2Q</small>
                </p>
                <div style={{ display: "grid", gap: 8 }}>
                  {economy.rents.map((r) => (
                    <dl key={r.name} className="dn-kv dn-num">
                      <dt style={{ fontWeight: 650, color: "var(--ink)" }}>{r.name} 상권</dt>
                      <dd />
                      {r.smallRent !== null && (
                        <>
                          <dt>소규모 상가</dt>
                          <dd>
                            {formatCount(r.smallRent)}원/㎡
                            {r.smallVacancy !== null ? ` · 공실 ${r.smallVacancy.toFixed(1)}%` : ""}
                          </dd>
                        </>
                      )}
                      {r.largeRent !== null && (
                        <>
                          <dt>중대형 상가</dt>
                          <dd>
                            {formatCount(r.largeRent)}원/㎡
                            {r.largeVacancy !== null ? ` · 공실 ${r.largeVacancy.toFixed(1)}%` : ""}
                          </dd>
                        </>
                      )}
                      {r.complexRent !== null && (
                        <>
                          <dt>집합 상가</dt>
                          <dd>
                            {formatCount(r.complexRent)}원/㎡
                            {r.complexVacancy !== null
                              ? ` · 공실 ${r.complexVacancy.toFixed(1)}%`
                              : ""}
                          </dd>
                        </>
                      )}
                    </dl>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
