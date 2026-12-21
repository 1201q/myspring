import { useEffect, useMemo, useRef, useState } from "react";
import type { MouseEvent as ReactMouseEvent } from "react";
import { Info, Layers, ListOrdered, X } from "lucide-react";
import BottomSheet from "./BottomSheet";
import type { LayerKey, LayerState } from "./layers";
import { DEFAULT_LAYERS, FILL_KEYS } from "./layers";
import {
  DEFAULT_LAYER_STYLES,
  MARK_COLORS,
  SIZE_OPTIONS,
  formatOpacityPct,
  isAllDefaultStyles,
  isDefaultLayerStyle,
  styleTargetTitle,
} from "./layerStyles";
import type {
  FillStyleKey,
  LayerStyles,
  PoiStyleKey,
  StatPalette,
  StyleTargetKey,
} from "./layerStyles";
import LayerStylePopover, { LayerStyleContent } from "./LayerStylePopover";
import PoiShapeIcon from "./PoiShapeIcon";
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

const POI_ITEMS: { key: PoiStyleKey; label: string }[] = [
  { key: "schools", label: "학교" },
  { key: "hospitals", label: "종합병원" },
  { key: "markets", label: "전통시장" },
  ...(import.meta.env.DEV ? [{ key: "culture" as const, label: "문화시설" }] : []),
];

const MARK_VAR = Object.fromEntries(MARK_COLORS.map((c) => [c.key, c.cssVar])) as Record<
  string,
  string
>;

function statStripVars(pal: StatPalette): string[] {
  if (pal === "violet") {
    return [
      "var(--stat-violet-1)",
      "var(--stat-violet-2)",
      "var(--stat-violet-3)",
      "var(--stat-violet-4)",
      "var(--stat-violet-5)",
    ];
  }
  if (pal === "emerald") {
    return [
      "var(--stat-emerald-1)",
      "var(--stat-emerald-2)",
      "var(--stat-emerald-3)",
      "var(--stat-emerald-4)",
      "var(--stat-emerald-5)",
    ];
  }
  if (pal === "amber") {
    return [
      "var(--stat-amber-1)",
      "var(--stat-amber-2)",
      "var(--stat-amber-3)",
      "var(--stat-amber-4)",
      "var(--stat-amber-5)",
    ];
  }
  if (pal === "rose") {
    return [
      "var(--stat-rose-1)",
      "var(--stat-rose-2)",
      "var(--stat-rose-3)",
      "var(--stat-rose-4)",
      "var(--stat-rose-5)",
    ];
  }
  if (pal === "gray") {
    return [
      "var(--stat-gray-1)",
      "var(--stat-gray-2)",
      "var(--stat-gray-3)",
      "var(--stat-gray-4)",
      "var(--stat-gray-5)",
    ];
  }
  return ["var(--stat-1)", "var(--stat-2)", "var(--stat-3)", "var(--stat-4)", "var(--stat-5)"];
}

function fillStripVars(
  fill: FillStyleKey,
  layerStyles: LayerStyles,
  dongSequential: boolean,
): string[] | null {
  if (fill === "dong") {
    if (dongSequential) return statStripVars(layerStyles.dong.statPalette);
    if (layerStyles.dong.palette === "safe") {
      return [
        "var(--dong-safe-neg-3)",
        "var(--dong-safe-neg-2)",
        "var(--dong-safe-even)",
        "var(--dong-safe-pos-2)",
        "var(--dong-safe-pos-3)",
      ];
    }
    if (layerStyles.dong.palette === "mintRose") {
      return [
        "var(--dong-mintrose-neg-3)",
        "var(--dong-mintrose-neg-2)",
        "var(--dong-mintrose-even)",
        "var(--dong-mintrose-pos-2)",
        "var(--dong-mintrose-pos-3)",
      ];
    }
    if (layerStyles.dong.palette === "indigoAmber") {
      return [
        "var(--dong-indigoamber-neg-3)",
        "var(--dong-indigoamber-neg-2)",
        "var(--dong-indigoamber-even)",
        "var(--dong-indigoamber-pos-2)",
        "var(--dong-indigoamber-pos-3)",
      ];
    }
    return [
      "var(--dong-neg-3)",
      "var(--dong-neg-2)",
      "var(--dong-even)",
      "var(--dong-pos-2)",
      "var(--dong-pos-3)",
    ];
  }
  if (fill === "population" || fill === "landPrice") {
    return statStripVars(layerStyles[fill].palette);
  }
  return null;
}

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
  layerStyles: LayerStyles;
  onLayerStylesChange: (next: LayerStyles) => void;
  dongSequential?: boolean;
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
 * Right-side LayerPanel and top-right trigger button (design system v4: LayerPanel + LayerStyle).
 * On phones, opens inside a scrimless BottomSheet so the map stays visible above it.
 */
export default function LayerPanel({
  layers,
  layerStyles,
  onLayerStylesChange,
  dongSequential = false,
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
  const [styleTarget, setStyleTarget] = useState<StyleTargetKey | null>(null);
  const [styleAnchorTop, setStyleAnchorTop] = useState(64);

  const activeCount = countActiveMapLayers(layers);
  const activeFill = (FILL_KEYS.find((k) => layers[k]) ?? null) as FillStyleKey | null;
  const isDefault = isDefaultLayers(layers) && isAllDefaultStyles(layerStyles);

  // Clear open style target if panel closes or the target layer is turned off.
  const activeStyleTarget: StyleTargetKey | null = (() => {
    if (!styleTarget) return null;
    if (!mobile && !open) return null;
    if (mobile && !mobileOpen) return null;
    if (styleTarget === "biz") return "biz";
    if (!layers[styleTarget]) return null;
    return styleTarget;
  })();

  const openStyle = (target: StyleTargetKey, event: ReactMouseEvent<HTMLButtonElement>) => {
    if (activeStyleTarget === target) {
      setStyleTarget(null);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    setStyleAnchorTop(Math.max(14, rect.top - 8));
    setStyleTarget(target);
  };

  const resetSingleStyle = (target: StyleTargetKey) => {
    onLayerStylesChange({
      ...layerStyles,
      [target]: { ...DEFAULT_LAYER_STYLES[target] },
    });
  };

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
    <button
      type="button"
      className={styles.reset}
      onClick={() => {
        setStyleTarget(null);
        onReset();
      }}
    >
      초기화
    </button>
  ) : null;

  const fillStrip = activeFill ? fillStripVars(activeFill, layerStyles, dongSequential) : null;
  const bizSizeLabel = SIZE_OPTIONS.find((s) => s.key === layerStyles.biz.size)?.label ?? "보통";
  const bizOpenVar = layerStyles.biz.palette === "safe" ? "var(--dong-safe-pos-3)" : "var(--open)";
  const bizCloseVar =
    layerStyles.biz.palette === "safe" ? "var(--dong-safe-neg-3)" : "var(--close)";

  const sections = (
    <>
      <section className={styles.sec} data-section="fill" aria-label="배경 지도">
        <div className={styles.secHead}>
          <span>배경 지도</span>
          <span className={styles.secTools}>
            {activeFill ? (
              <button
                type="button"
                data-style-trigger="true"
                className={`${styles.styleBtn} ${styles.styleBtnFill}`}
                aria-expanded={activeStyleTarget === activeFill}
                aria-label="배경 지도 스타일"
                onClick={(e) => openStyle(activeFill, e)}
              >
                {fillStrip && (
                  <span className={styles.strip} aria-hidden="true">
                    {fillStrip.map((v, i) => (
                      <i key={i} style={{ background: v }} />
                    ))}
                  </span>
                )}
                <span className="dn-num">{formatOpacityPct(layerStyles[activeFill].opacity)}</span>
              </button>
            ) : (
              <small>하나만 선택</small>
            )}
          </span>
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
        {POI_ITEMS.map(({ key, label }) => {
          const on = layers[key];
          const poiStyle = layerStyles[key];
          const colorVar = MARK_VAR[poiStyle.color] ?? "var(--mark-blue)";
          return (
            <div key={key}>
              <div className={styles.rowGroup}>
                {on ? (
                  <button
                    type="button"
                    data-style-trigger="true"
                    className={`${styles.styleBtn} ${styles.styleBtnMark}`}
                    aria-expanded={activeStyleTarget === key}
                    aria-label={`${label} 스타일`}
                    title={`${label} 스타일`}
                    onClick={(e) => openStyle(key, e)}
                  >
                    <PoiShapeIcon shape={poiStyle.shape} color={colorVar} size={11} />
                  </button>
                ) : (
                  <span className={styles.dimMark} aria-hidden="true">
                    <PoiShapeIcon shape={poiStyle.shape} color={colorVar} size={11} />
                  </span>
                )}
                <button
                  type="button"
                  className={styles.rowSw}
                  role="switch"
                  aria-checked={on}
                  onClick={() => onToggle(key)}
                >
                  <span className={styles.lbl}>{label}</span>
                  <span className="dn-switch" aria-hidden="true" />
                </button>
              </div>
              {on && <div className={styles.sub} ref={bindSubSlot[key]} />}
            </div>
          );
        })}
      </section>

      <section className={styles.sec} data-section="display" aria-label="표시">
        <div className={styles.secHead}>
          <span>표시</span>
        </div>
        <div className={styles.rowStatic}>
          <span className={styles.lbl}>개업·폐업 점</span>
          <button
            type="button"
            data-style-trigger="true"
            className={`${styles.styleBtn} ${styles.styleBtnFill}`}
            aria-expanded={activeStyleTarget === "biz"}
            aria-label="개업·폐업 점 스타일"
            onClick={(e) => openStyle("biz", e)}
          >
            <span className={styles.bizPair} aria-hidden="true">
              <i
                className={styles.bizDot}
                style={{
                  background: bizOpenVar,
                  opacity: layerStyles.biz.showOpen ? 1 : 0.22,
                }}
              />
              <i
                className={styles.bizRing}
                style={{
                  borderColor: bizCloseVar,
                  opacity: layerStyles.biz.showClose ? 1 : 0.22,
                }}
              />
            </span>
            <span>
              {!layerStyles.biz.showOpen && !layerStyles.biz.showClose ? "숨김" : bizSizeLabel}
            </span>
          </button>
        </div>
        <div className={styles.bizToggles} role="group" aria-label="개업·폐업 점 표시">
          <button
            type="button"
            aria-pressed={layerStyles.biz.showOpen}
            onClick={() =>
              onLayerStylesChange({
                ...layerStyles,
                biz: { ...layerStyles.biz, showOpen: !layerStyles.biz.showOpen },
              })
            }
          >
            <i
              className={styles.bizDot}
              style={{
                background: bizOpenVar,
                opacity: layerStyles.biz.showOpen ? 1 : 0.35,
              }}
              aria-hidden="true"
            />
            <span>개업</span>
          </button>
          <button
            type="button"
            aria-pressed={layerStyles.biz.showClose}
            onClick={() =>
              onLayerStylesChange({
                ...layerStyles,
                biz: { ...layerStyles.biz, showClose: !layerStyles.biz.showClose },
              })
            }
          >
            <i
              className={styles.bizRing}
              style={{
                borderColor: bizCloseVar,
                opacity: layerStyles.biz.showClose ? 1 : 0.35,
              }}
              aria-hidden="true"
            />
            <span>폐업</span>
          </button>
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
          className={styles.row}
          role="switch"
          aria-checked={layerStyles.showLegend}
          onClick={() =>
            onLayerStylesChange({ ...layerStyles, showLegend: !layerStyles.showLegend })
          }
        >
          <span className={styles.lbl}>범례 표시</span>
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
    if (activeStyleTarget) {
      const targetDefault = isDefaultLayerStyle(layerStyles, activeStyleTarget);
      return (
        <BottomSheet
          id="layer-panel"
          title={`${styleTargetTitle(activeStyleTarget)} 스타일`}
          variant="layer"
          scrim={false}
          onBack={() => setStyleTarget(null)}
          headerActions={
            !targetDefault ? (
              <button
                type="button"
                className={styles.reset}
                onClick={() => resetSingleStyle(activeStyleTarget)}
              >
                기본값
              </button>
            ) : null
          }
          onClose={() => {
            setStyleTarget(null);
            onMobileOpenChange(false);
          }}
        >
          <LayerStyleContent
            target={activeStyleTarget}
            layerStyles={layerStyles}
            layers={layers}
            dongSequential={dongSequential}
            onChange={onLayerStylesChange}
            mobile
          />
        </BottomSheet>
      );
    }
    return (
      <BottomSheet
        id="layer-panel"
        title="지도 레이어"
        variant="layer"
        scrim={false}
        headerActions={resetButton}
        onClose={() => {
          setStyleTarget(null);
          onMobileOpenChange(false);
        }}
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

      {open && activeStyleTarget && (
        <LayerStylePopover
          target={activeStyleTarget}
          anchorTop={styleAnchorTop}
          layerStyles={layerStyles}
          layers={layers}
          dongSequential={dongSequential}
          onChange={onLayerStylesChange}
          onResetTarget={resetSingleStyle}
          onClose={() => setStyleTarget(null)}
        />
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
