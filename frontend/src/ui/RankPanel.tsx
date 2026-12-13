import { useState } from "react";
import type { ReactNode } from "react";
import { ChevronDown, ChevronUp, ListOrdered } from "lucide-react";
import styles from "./RankPanel.module.css";
import { stackMapPanel } from "./mapPanelStack";
import BottomSheet from "./BottomSheet";
import { useIsMobile } from "./useIsMobile";

/** 업종 is always there; the others come with their layer. */
export type RankTab = "biz" | "dong" | "station" | "market";
const RANK_TAB_LABEL: Record<RankTab, string> = {
  biz: "업종",
  dong: "동",
  station: "역",
  market: "상권",
};

type Props = {
  tabs: RankTab[];
  tab: RankTab;
  onTab: (tab: RankTab) => void;
  /** First place of the current tab, for the collapsed pill. */
  top?: { name: string; value: string } | null;
  /** Tab body. When absent, the body is left empty for the layer's owner to portal into. */
  children?: ReactNode;
  bodyRef?: (el: HTMLDivElement | null) => void;
};

/**
 * Left list panel under the filter capsule (design system: RankPanel). The only place that answers
 * "where is there most": one tab per list, rows look the same in every tab. Phones keep it as a pill
 * and open the same tabs in a bottom sheet.
 */
export default function RankPanel({ tabs, tab, onTab, top, children, bodyRef }: Props) {
  const mobile = useIsMobile();
  // 패널이 지도를 가릴 만한 화면에서는 접힌 채로 시작합니다.
  const [collapsed, setCollapsed] = useState(
    () => typeof window !== "undefined" && window.innerWidth < 1100,
  );
  const [sheet, setSheet] = useState(false);
  const tabBar = (
    <div className="dn-seg is-full" role="tablist" aria-label="순위 목록">
      {tabs.map((key) => (
        <button
          key={key}
          type="button"
          role="tab"
          id={`rank-tab-${key}`}
          aria-selected={key === tab}
          aria-controls="rank-body"
          onClick={() => onTab(key)}
        >
          {RANK_TAB_LABEL[key]}
        </button>
      ))}
    </div>
  );
  const body = (
    <div
      id="rank-body"
      className={styles.body}
      role="tabpanel"
      aria-labelledby={`rank-tab-${tab}`}
      ref={bodyRef}
    >
      {children}
    </div>
  );
  if (mobile ? !sheet : collapsed)
    return (
      <button
        type="button"
        ref={stackMapPanel}
        className={`${styles.pill} dn-glass`}
        aria-expanded="false"
        aria-controls="rank-panel"
        onClick={() => (mobile ? setSheet(true) : setCollapsed(false))}
      >
        <ListOrdered aria-hidden="true" />
        <span>{RANK_TAB_LABEL[tab]}</span>
        {top && (
          <>
            <span className={styles["pill-top"]}>1위 {top.name}</span>
            <span className={`${styles["pill-n"]} dn-num`}>{top.value}</span>
          </>
        )}
        {mobile ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
      </button>
    );
  if (mobile)
    return (
      <BottomSheet id="rank-panel" title="순위" onClose={() => setSheet(false)}>
        {/* Picking a row moves the map there, so the sheet steps aside. The rows are portaled in by
            each layer, so React events don't pass through here; listen on the DOM instead. */}
        <div
          className={styles.sheet}
          ref={(node) => {
            const close = (event: MouseEvent) => {
              // Next task: the row's own onClick (dispatched at the React root) runs first.
              if ((event.target as Element).closest("[data-rank-row]"))
                window.setTimeout(() => setSheet(false));
            };
            node?.addEventListener("click", close);
            return () => node?.removeEventListener("click", close);
          }}
        >
          {tabs.length > 1 && tabBar}
          {body}
        </div>
      </BottomSheet>
    );
  return (
    <section
      ref={stackMapPanel}
      id="rank-panel"
      className={`${styles.rank} dn-glass`}
      aria-label="순위"
    >
      <div className={styles.head}>
        {tabs.length > 1 ? tabBar : <h2>개업 많은 순</h2>}
        <button
          type="button"
          className="dn-iconbtn"
          aria-label="순위 접기"
          aria-expanded="true"
          onClick={() => setCollapsed(true)}
        >
          <ChevronUp aria-hidden="true" />
        </button>
      </div>
      {body}
    </section>
  );
}
