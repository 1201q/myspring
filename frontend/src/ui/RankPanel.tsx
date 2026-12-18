import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { ListOrdered, X } from "lucide-react";
import BottomSheet from "./BottomSheet";
import { stackMapPanel } from "./mapPanelStack";
import styles from "./RankPanel.module.css";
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
  /** First place of the current tab, for the collapsed trigger button. */
  top?: { name: string; value: string } | null;
  /** Scope summary shown above the sheet title (e.g. "서울 마포구 · 2024.01 – 2024.03"). */
  scopeLabel?: string;
  /** Notifies parent when desktop sheet opens/closes so Legend and PlaybackBar step aside. */
  onOpenChange?: (open: boolean) => void;
  /** Mobile: controlled open state driven by the '순위' chip at the end of LayerChips. */
  mobileOpen?: boolean;
  onMobileOpenChange?: (open: boolean) => void;
  /** Tab body. When absent, the body is left empty for the layer's owner to portal into. */
  children?: ReactNode;
  bodyRef?: (el: HTMLDivElement | null) => void;
};

/**
 * Left rank trigger button + slide-in sheet (design system v2: RankPanel).
 * On phones, opened from the '순위' chip in LayerChips via BottomSheet.
 */
export default function RankPanel({
  tabs,
  tab,
  onTab,
  top,
  scopeLabel,
  onOpenChange,
  mobileOpen = false,
  onMobileOpenChange,
  children,
  bodyRef,
}: Props) {
  const mobile = useIsMobile();
  const [desktopOpen, setDesktopOpen] = useState(
    () => typeof window !== "undefined" && window.innerWidth >= 1100,
  );

  useEffect(() => {
    onOpenChange?.(!mobile && desktopOpen);
  }, [mobile, desktopOpen, onOpenChange]);

  const tabBar = (
    <div className={styles.tabs} role="tablist" aria-label="순위 목록">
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

  if (mobile) {
    if (!mobileOpen) return null;
    return (
      <BottomSheet
        id="rank-panel"
        title="순위"
        onClose={() => onMobileOpenChange?.(false)}
      >
        <div
          className={styles.mobileSheet}
          ref={(node) => {
            const close = (event: MouseEvent) => {
              if ((event.target as Element).closest("[data-rank-row]"))
                window.setTimeout(() => onMobileOpenChange?.(false));
            };
            node?.addEventListener("click", close);
            return () => node?.removeEventListener("click", close);
          }}
        >
          {tabs.length > 1 && <div className="dn-seg is-full" role="tablist">{tabs.map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={key === tab}
              onClick={() => onTab(key)}
            >
              {RANK_TAB_LABEL[key]}
            </button>
          ))}</div>}
          {body}
        </div>
      </BottomSheet>
    );
  }

  if (!desktopOpen) {
    const valClass = top?.value.startsWith("+")
      ? styles["is-up"]
      : top?.value.startsWith("−") || top?.value.startsWith("-")
        ? styles["is-down"]
        : "";
    return (
      <button
        type="button"
        className={`${styles.trigger} dn-surface`}
        aria-expanded="false"
        aria-controls="rank-panel"
        onClick={() => setDesktopOpen(true)}
      >
        <ListOrdered aria-hidden="true" />
        <span>순위</span>
        {top && (
          <>
            <b>1위 {top.name}</b>
            <span className={`${styles.triggerVal} ${valClass} dn-num`}>{top.value}</span>
          </>
        )}
      </button>
    );
  }

  return (
    <section
      ref={stackMapPanel}
      id="rank-panel"
      className={`${styles.sheet} dn-raised`}
      aria-label="순위"
    >
      <div className={styles.sheetHead}>
        <div>
          {scopeLabel && <small className="dn-num">{scopeLabel}</small>}
          <h2>순위</h2>
        </div>
        <button
          type="button"
          className="dn-iconbtn"
          aria-label="순위 닫기"
          aria-expanded="true"
          onClick={() => setDesktopOpen(false)}
        >
          <X aria-hidden="true" />
        </button>
      </div>
      {tabs.length > 1 && tabBar}
      {body}
    </section>
  );
}
