import { useEffect, useMemo, useRef, useState } from "react";
import { Info, Layers, ListOrdered, X } from "lucide-react";
import BottomSheet from "./BottomSheet";
import type { LayerKey, LayerState } from "./layers";
import { DEFAULT_LAYERS, FILL_KEYS } from "./layers";
import styles from "./LayerPanel.module.css";
import { useIsMobile } from "./useIsMobile";
import { useScrollFade } from "./useScrollFade";

export type LayerSection = "fill" | "overlay" | "poi" | "display";

const FILL_OPTIONS: { key: LayerKey | null; label: string }[] = [
  { key: "dong", label: "동별" },
  { key: "population", label: "인구" },
  { key: "landPrice", label: "공시지가" },
  { key: "landZones", label: "용도지역" },
  { key: "elevation", label: "고도" },
  { key: null, label: "없음" },
];

const POI_ITEMS: { key: LayerKey; label: string; color: string }[] = [
  { key: "schools", label: "학교", color: "var(--poi-school)" },
  { key: "hospitals", label: "종합병원", color: "var(--poi-hospital)" },
  { key: "markets", label: "전통시장", color: "var(--poi-market)" },
  ...(import.meta.env.DEV
    ? [{ key: "culture" as const, label: "문화시설", color: "var(--poi-culture)" }]
    : []),
];

const SUB_KEYS: LayerKey[] = [
  "dong",
  "population",
  "elevation",
  "landZones",
  "landPrice",
  "commercialRent",
  "subway",
  "schools",
  "hospitals",
  "markets",
  "culture",
];

/** Active map layer count: fill (0–1) + rent + subway + POI layers (excludes temporary/rank). */
export function countActiveMapLayers(layers: LayerState): number {
  let count = FILL_KEYS.some((key) => layers[key]) ? 1 : 0;
  if (layers.commercialRent) count += 1;
  if (layers.subway) count += 1;
  for (const item of POI_ITEMS) if (layers[item.key]) count += 1;
  return count;
}

/** True when every layer matches DEFAULT_LAYERS. */
export function isDefaultLayers(layers: LayerState): boolean {
  return (Object.keys(DEFAULT_LAYERS) as LayerKey[]).every(
    (key) => layers[key] === DEFAULT_LAYERS[key],
  );
}

type Props = {
  layers: LayerState;
  onToggle: (key: LayerKey) => void;
  onSelectFill: (key: LayerKey | null) => void;
  onReset: () => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mobileOpen: boolean;
  onMobileOpenChange: (open: boolean) => void;
  scrollToSection?: { section: LayerSection; seq: number } | null;
  onSubSlot: (key: LayerKey, el: HTMLDivElement | null) => void;
};

/**
 * Right-side LayerPanel and top-right trigger button (design system v2 c3: LayerPanel).
 * On phones, opens inside a scrimless BottomSheet so the map stays visible above it.
 */
export default function LayerPanel({
  layers,
  onToggle,
  onSelectFill,
  onReset,
  open,
  onOpenChange,
  mobileOpen,
  onMobileOpenChange,
  scrollToSection,
  onSubSlot,
}: Props) {
  const mobile = useIsMobile();
  const bodyRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [showNote, setShowNote] = useState(false);

  const activeCount = countActiveMapLayers(layers);
  const activeFill = FILL_KEYS.find((k) => layers[k]) ?? null;
  const isDefault = isDefaultLayers(layers);

  useScrollFade(bodyRef, [open, mobile, layers, showNote]);

  useEffect(() => {
    if (!scrollToSection) return;
    if (mobile && !mobileOpen) return;
    if (!mobile && !open) return;
    const selector = `[data-section="${scrollToSection.section}"]`;
    const timer = window.setTimeout(() => {
      const target = document.getElementById("layer-panel")?.querySelector(selector);
      target?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [scrollToSection, mobile, mobileOpen, open]);

  const bindSubSlot = useMemo(() => {
    return Object.fromEntries(
      SUB_KEYS.map((key) => [key, (el: HTMLDivElement | null) => onSubSlot(key, el)]),
    ) as Record<LayerKey, (el: HTMLDivElement | null) => void>;
  }, [onSubSlot]);

  const resetButton = !isDefault ? (
    <button type="button" className={styles.reset} onClick={onReset}>
      초기화
    </button>
  ) : null;

  const sections = (
    <>
      <section className={styles.sec} data-section="fill" aria-label="배경 지도">
        <div className={styles.secHead}>
          <span>배경 지도</span>
          <small>하나만 선택</small>
        </div>
        <div className={styles.fillgrid} role="radiogroup" aria-label="배경 지도">
          {FILL_OPTIONS.map(({ key, label }) => {
            const checked = activeFill === key;
            return (
              <button
                key={key ?? "none"}
                type="button"
                role="radio"
                aria-checked={checked}
                onClick={() => onSelectFill(key)}
              >
                {label}
              </button>
            );
          })}
        </div>
        {layers.dong && <div className={styles.sub} ref={bindSubSlot.dong} />}
        {layers.population && <div className={styles.sub} ref={bindSubSlot.population} />}
      </section>

      <section className={styles.sec} data-section="overlay" aria-label="겹쳐 보기">
        <div className={styles.secHead}>
          <span>겹쳐 보기</span>
        </div>
        <button
          type="button"
          className={styles.row}
          role="switch"
          aria-checked={layers.commercialRent}
          onClick={() => onToggle("commercialRent")}
        >
          <span className={styles.lbl}>상가 임대료·공실률</span>
          <span className="dn-switch" aria-hidden="true" />
        </button>
        {layers.commercialRent && (
          <div className={styles.sub} ref={bindSubSlot.commercialRent} />
        )}

        <button
          type="button"
          className={styles.row}
          role="switch"
          aria-checked={layers.subway}
          onClick={() => onToggle("subway")}
        >
          <span className={styles.lbl}>지하철 노선</span>
          <span className="dn-switch" aria-hidden="true" />
        </button>
        {layers.subway && <div className={styles.sub} ref={bindSubSlot.subway} />}
      </section>

      <section className={styles.sec} data-section="poi" aria-label="주변 시설">
        <div className={styles.secHead}>
          <span>주변 시설</span>
          <small>여러 개</small>
        </div>
        {POI_ITEMS.map(({ key, label, color }) => {
          const on = layers[key];
          return (
            <div key={key}>
              <button
                type="button"
                className={styles.row}
                role="switch"
                aria-checked={on}
                onClick={() => onToggle(key)}
              >
                <span className={styles.dot} style={{ background: color }} aria-hidden="true" />
                <span className={styles.lbl}>{label}</span>
                <span className="dn-switch" aria-hidden="true" />
              </button>
              {on && <div className={styles.sub} ref={bindSubSlot[key]} />}
            </div>
          );
        })}
      </section>

      <section className={styles.sec} data-section="display" aria-label="표시">
        <div className={styles.secHead}>
          <span>표시</span>
        </div>
        <button
          type="button"
          className={styles.row}
          role="switch"
          aria-checked={layers.temporary}
          onClick={() => onToggle("temporary")}
        >
          <span className={styles.lbl}>한시·단기 업소 포함</span>
          <span className="dn-switch" aria-hidden="true" />
        </button>
        <button
          type="button"
          className={styles.row}
          role="switch"
          aria-checked={layers.rank}
          onClick={() => onToggle("rank")}
        >
          <span className={styles.lbl}>순위 버튼</span>
          <span className="dn-switch" aria-hidden="true" />
        </button>
        <button
          type="button"
          className={styles.notebtn}
          aria-expanded={showNote}
          onClick={() => setShowNote((v) => !v)}
        >
          <Info aria-hidden="true" />
          <span>인허가 기준 안내</span>
        </button>
        {showNote && (
          <p className={`dn-note ${styles.inlineNote}`}>
            45일 이하 단기 폐업·축제 부스는 집계와 지도에 포함됩니다. 인허가 기준이라 실제 영업
            수와 다를 수 있습니다.
          </p>
        )}
      </section>
    </>
  );

  if (mobile) {
    if (!mobileOpen) return null;
    return (
      <BottomSheet
        id="layer-panel"
        title="지도 레이어"
        variant="layer"
        scrim={false}
        headerActions={resetButton}
        onClose={() => onMobileOpenChange(false)}
      >
        <div className={styles.mobileBody}>{sections}</div>
      </BottomSheet>
    );
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`${styles.trigger} dn-surface${open ? ` ${styles.triggerHidden}` : ""}`}
        aria-expanded={open}
        aria-controls="layer-panel"
        tabIndex={open ? -1 : 0}
        onClick={() => onOpenChange(true)}
      >
        <Layers aria-hidden="true" />
        <span>레이어</span>
        <span className={`${styles.cnt} dn-num`}>{activeCount}</span>
      </button>

      {open && (
        <aside id="layer-panel" className={`${styles.panel} dn-raised`} aria-label="지도 레이어">
          <div className={styles.head}>
            <h3>지도 레이어</h3>
            <div className={styles.acts}>
              {resetButton}
              <button
                type="button"
                className="dn-iconbtn"
                aria-label="레이어 닫기"
                onClick={() => {
                  onOpenChange(false);
                  triggerRef.current?.focus();
                }}
              >
                <X aria-hidden="true" />
              </button>
            </div>
          </div>
          <div ref={bodyRef} className={`${styles.body} dn-scroll dn-scroll-fade`}>
            {sections}
          </div>
        </aside>
      )}
    </>
  );
}

/** Mobile second top row: '레이어 n' and '순위 · 1위' quick action buttons. */
export function MobileQuickActions({
  activeCount,
  layerOpen,
  onOpenLayers,
  showRank,
  rankOpen,
  rankTopName,
  onOpenRank,
}: {
  activeCount: number;
  layerOpen: boolean;
  onOpenLayers: () => void;
  showRank: boolean;
  rankOpen: boolean;
  rankTopName?: string;
  onOpenRank: () => void;
}) {
  return (
    <div className={styles.mobActions}>
      <button
        type="button"
        className={`dn-chip${layerOpen || activeCount > 0 ? " is-on" : ""}`}
        aria-haspopup="dialog"
        aria-expanded={layerOpen}
        aria-controls={layerOpen ? "layer-panel" : undefined}
        onClick={onOpenLayers}
      >
        <Layers aria-hidden="true" />
        <span>레이어</span>
        <span className="cnt dn-num">{activeCount}</span>
      </button>
      {showRank && (
        <button
          type="button"
          className={`dn-chip${rankOpen ? " is-on" : ""}`}
          aria-haspopup="dialog"
          aria-expanded={rankOpen}
          aria-controls={rankOpen ? "rank-panel" : undefined}
          onClick={onOpenRank}
        >
          <ListOrdered aria-hidden="true" />
          <span className={styles.mobRankLabel}>
            {rankTopName ? `순위 · ${rankTopName}` : "순위"}
          </span>
        </button>
      )}
    </div>
  );
}
