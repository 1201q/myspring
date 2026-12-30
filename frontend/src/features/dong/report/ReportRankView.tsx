import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import { formatCount, formatDelta } from "../../../lib/format";
import { slidingIndicator } from "../../../lib/slidingIndicator";
import { useScrollFade } from "../../../ui/useScrollFade";
import type { ChildRankItem, DongReportModel } from "../dongReport";
import s from "./ReportRankView.module.css";

export type RankSubKey = "area" | "dong" | "station" | "market";
export type RankSortKey = "점포" | "순증" | "생존율";

const SUB_LABELS: Record<RankSubKey, string> = {
  area: "시군구",
  dong: "행정동",
  station: "역",
  market: "상권",
};

const SORT_KEYS: RankSortKey[] = ["점포", "순증", "생존율"];

function sortVal(item: ChildRankItem, key: RankSortKey): number | null {
  switch (key) {
    case "점포":
      return item.active;
    case "순증":
      return item.net12m;
    case "생존율":
      return item.survival3;
  }
}

export default function ReportRankView({
  header,
  report,
  availableSubs,
  activeSub,
  onSubChange,
  sortKey,
  onSortChange,
  showAll,
  onToggleShowAll,
  onReturn,
  onPickArea,
  onPickDong,
  rankBodyRef,
}: {
  header: ReactNode;
  report: DongReportModel;
  availableSubs: RankSubKey[];
  activeSub: RankSubKey;
  onSubChange: (sub: RankSubKey) => void;
  sortKey: RankSortKey;
  onSortChange: (key: RankSortKey) => void;
  showAll: boolean;
  onToggleShowAll: () => void;
  onReturn: () => void;
  onPickArea?: (code: string) => void;
  onPickDong?: (code: string) => void;
  rankBodyRef?: (el: HTMLDivElement | null) => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const isPortal = activeSub === "station" || activeSub === "market";
  const rawItems = activeSub === "area" ? report.childAreas : report.childDongs;

  const sorted = useMemo(() => {
    return [...rawItems].sort((a, b) => {
      const av = sortVal(a, sortKey);
      const bv = sortVal(b, sortKey);
      if (av === null && bv === null) return b.active - a.active;
      if (av === null) return 1;
      if (bv === null) return -1;
      return bv - av || b.active - a.active;
    });
  }, [rawItems, sortKey]);

  const isNet = sortKey === "순증";
  const maxVal = useMemo(() => {
    if (isNet) return Math.max(1, ...sorted.map((c) => Math.max(c.open12m, c.close12m)));
    return Math.max(1, ...sorted.map((c) => sortVal(c, sortKey) ?? 0));
  }, [sorted, sortKey, isNet]);

  const visible = showAll ? sorted : sorted.slice(0, 15);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [activeSub, report.code]);

  useScrollFade(scrollRef, [activeSub, sortKey, showAll, report.code, isPortal]);

  return (
    <div className={s.root}>
      <div className={s.fixed}>
        {header}
        <div className={s.nav}>
          <span className={s.title}>순위</span>
          <button type="button" className={s.backPill} onClick={onReturn}>
            <ChevronLeft size={14} aria-hidden="true" />
            리포트
          </button>
        </div>
        {availableSubs.length > 1 && (
          <div className={s.subTabs}>
            <div ref={slidingIndicator} className="dn-seg is-full" role="tablist" aria-label="순위 종류">
              {availableSubs.map((sub) => (
                <button
                  key={sub}
                  type="button"
                  role="tab"
                  aria-selected={activeSub === sub}
                  onClick={() => onSubChange(sub)}
                >
                  {SUB_LABELS[sub]}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {isPortal ? (
        <div className={s.portalWrap} ref={rankBodyRef} />
      ) : (
        <div ref={scrollRef} className={`${s.scroll} dn-scroll dn-scroll-fade`}>
          <div className={s.meta}>
            <strong>{activeSub === "area" ? `${report.name} 시군구` : `${report.name} 행정동`}</strong>
            <small>{sorted.length}곳 · 누르면 이동</small>
          </div>
          <div className={s.sortWrap}>
            <div ref={slidingIndicator} className="dn-seg is-full" role="group" aria-label="정렬 지표">
              {SORT_KEYS.map((k) => (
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
          </div>
          <div className={s.list}>
            {visible.map((item, idx) => {
              const v = sortVal(item, sortKey);
              return (
                <button
                  key={item.code}
                  type="button"
                  className={s.row}
                  data-rank-row
                  data-tip={`${item.sub ? `${item.sub} ` : ""}${item.name} · 점포 ${formatCount(item.active)}개 · 1년 개업 ${formatCount(item.open12m)} / 폐업 ${formatCount(item.close12m)}`}
                  onClick={() => {
                    if (item.kind === "area") onPickArea?.(item.code);
                    else onPickDong?.(item.code);
                  }}
                >
                  <span className={`${s.num}${idx < 3 ? ` ${s.numTop}` : ""}`}>{idx + 1}</span>
                  <span className={s.name}>
                    {item.name}
                    {item.sub && <small>{item.sub}</small>}
                  </span>
                  {isNet ? (
                    <span className={s.netBar} aria-hidden="true">
                      <span>
                        {item.close12m > 0 && (
                          <i
                            className={s.netClose}
                            style={{ width: `${(item.close12m / maxVal) * 100}%` }}
                          />
                        )}
                      </span>
                      <span>
                        {item.open12m > 0 && (
                          <i
                            className={s.netOpen}
                            style={{ width: `${(item.open12m / maxVal) * 100}%` }}
                          />
                        )}
                      </span>
                    </span>
                  ) : (
                    <span className={s.bar} aria-hidden="true">
                      {v !== null && v > 0 && (
                        <i style={{ width: `${Math.min(100, (v / maxVal) * 100)}%` }} />
                      )}
                    </span>
                  )}
                  <span
                    className={
                      v === null
                        ? s.na
                        : `${s.val}${isNet ? (v > 0 ? ` ${s.plus}` : v < 0 ? ` ${s.minus}` : "") : ""}`
                    }
                  >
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
            <button
              type="button"
              className={s.more}
              aria-expanded={showAll}
              onClick={onToggleShowAll}
            >
              {showAll ? "접기" : `나머지 ${sorted.length - 15}곳 보기`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
