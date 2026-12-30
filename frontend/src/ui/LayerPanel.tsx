import { dongPalette, statPalette, bizPalette } from "./palettes";
import { Fragment, memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { MouseEvent as ReactMouseEvent } from "react";
import { BarChart3, Info, Layers, X } from "lucide-react";
import BottomSheet from "./BottomSheet";
import type { LayerKey, LayerState } from "./layers";
import {
  type LayerSection,
  countActiveMapLayers,
  isDefaultLayers,
  FILL_KEYS,
  FILL_ITEMS,
  OVERLAY_ITEMS,
  POI_ITEMS,
} from "./layers";
import {
  DEFAULT_LAYER_STYLES,
  MARK_COLORS,
  SIZE_OPTIONS,
  formatOpacityPct,
  isAllDefaultStyles,
  isDefaultLayerStyle,
  styleTargetTitle,
} from "./layerStyles";
import type { FillStyleKey, LayerStyles, StyleTargetKey } from "./layerStyles";
import LayerStylePopover, { LayerStyleContent } from "./LayerStylePopover";
import LayerStylePreview from "./LayerStylePreview";
import PoiShapeIcon from "./PoiShapeIcon";
import styles from "./LayerPanel.module.css";
import { useIsMobile } from "./useIsMobile";
import { useScrollFade } from "./useScrollFade";

const FILL_OPTIONS = [...FILL_ITEMS, { key: null, label: "없음" }];

const MARK_VAR = Object.fromEntries(MARK_COLORS.map((c) => [c.key, c.cssVar])) as Record<
  string,
  string
>;

function fillStripVars(
  fill: FillStyleKey,
  layerStyles: LayerStyles,
  dongSequential: boolean,
): string[] | null {
  if (fill === "dong") {
    return dongSequential
      ? statPalette(layerStyles.dong.statPalette).vars
      : dongPalette(layerStyles.dong.palette).strip;
  }
  if (fill === "population" || fill === "landPrice") {
    return statPalette(layerStyles[fill].palette).vars;
  }
  return null;
}

function FillLayerSlots({
  active,
  onSubSlot,
}: {
  active: "dong" | "population" | null;
  onSubSlot: Props["onSubSlot"];
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const dongRef = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef(active);
  const [animReady, setAnimReady] = useState(false);

  useEffect(() => {
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => setAnimReady(true));
    });
    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, []);

  // Register/unregister portal targets for dong & population.
  useEffect(() => {
    onSubSlot("dong", active === "dong" ? dongRef.current : null);
    onSubSlot("population", active === "population" ? popRef.current : null);
    return () => {
      onSubSlot("dong", null);
      onSubSlot("population", null);
    };
  }, [active, onSubSlot]);

  // Always keep wrap height in px (never `auto`) so CSS transitions work from the very first switch.
  // While `active` is non-null, ignore transient 0px frames during portal handoff so it never dips to 0.
  useEffect(() => {
    const wrap = wrapRef.current;
    const inner = innerRef.current;
    if (!wrap || !inner) return;

    const sync = () => {
      if (!activeRef.current) {
        wrap.style.height = "0px";
        return;
      }
      const h = inner.offsetHeight;
      if (h > 0) {
        wrap.style.height = `${h}px`;
      }
    };

    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(inner);
    return () => ro.disconnect();
  }, []);

  // Collapse smoothly to 0px when switching to a fill without sub-controls (e.g. 공시지가/고도/없음).
  useLayoutEffect(() => {
    activeRef.current = active;
    const wrap = wrapRef.current;
    if (!wrap) return;
    if (!active) {
      wrap.style.height = "0px";
    }
  }, [active]);

  return (
    <div
      ref={wrapRef}
      className={styles.fillSlotWrap}
      data-open={active ? "true" : "false"}
      data-anim={animReady ? "true" : undefined}
      aria-hidden={!active || undefined}
    >
      <div ref={innerRef} className={styles.fillSlotInner}>
        <div
          ref={dongRef}
          className={`${styles.sub}${active === "dong" ? ` ${styles.subActive}` : ""}`}
          hidden={active !== "dong"}
        />
        <div
          ref={popRef}
          className={`${styles.sub}${active === "population" ? ` ${styles.subActive}` : ""}`}
          hidden={active !== "population"}
        />
      </div>
    </div>
  );
}

function LayerSlot({
  layer,
  open,
  onSubSlot,
}: {
  layer: LayerKey;
  open: boolean;
  onSubSlot: Props["onSubSlot"];
}) {
  const innerRef = useRef<HTMLDivElement>(null);
  const [hasContent, setHasContent] = useState(false);
  const [animReady, setAnimReady] = useState(false);

  useEffect(() => {
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => setAnimReady(true));
    });
    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, []);

  useEffect(() => {
    const node = innerRef.current;
    onSubSlot(layer, open ? node : null);
    return () => onSubSlot(layer, null);
  }, [layer, open, onSubSlot]);

  useEffect(() => {
    const node = innerRef.current;
    if (!node) return;
    const sync = () => setHasContent(node.childElementCount > 0);
    sync();
    const mo = new MutationObserver(sync);
    mo.observe(node, { childList: true });
    return () => mo.disconnect();
  }, []);

  const expanded = open && hasContent;

  return (
    <div
      className={styles.subWrap}
      data-open={expanded ? "true" : "false"}
      data-anim={animReady ? "true" : undefined}
      aria-hidden={!expanded || undefined}
    >
      <div className={styles.subClip}>
        <div className={styles.sub} ref={innerRef} />
      </div>
    </div>
  );
}

type Props = {
  layers: LayerState;
  layerStyles: LayerStyles;
  onLayerStylesChange: (next: LayerStyles) => void;
  dongSequential?: boolean;
  onToggle: (key: LayerKey) => void;
  onSelectFill: (key: FillStyleKey | null) => void;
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
function LayerPanel({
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
  const activeFill = FILL_KEYS.find((k) => layers[k]) ?? null;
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
  const { openVar: bizOpenVar, closeVar: bizCloseVar } = bizPalette(layerStyles.biz.palette);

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
        <FillLayerSlots
          active={layers.dong ? "dong" : layers.population ? "population" : null}
          onSubSlot={onSubSlot}
        />
      </section>

      <section className={styles.sec} data-section="overlay" aria-label="겹쳐 보기">
        <div className={styles.secHead}>
          <span>겹쳐 보기</span>
        </div>
        {OVERLAY_ITEMS.map(({ key, title }) => (
          <Fragment key={key}>
            <button
              type="button"
              className={styles.row}
              role="switch"
              aria-checked={layers[key]}
              onClick={() => onToggle(key)}
            >
              <span className={styles.lbl}>{title}</span>
              <span className="dn-switch" aria-hidden="true" />
            </button>
            <LayerSlot layer={key} open={layers[key]} onSubSlot={onSubSlot} />
          </Fragment>
        ))}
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
              <LayerSlot layer={key} open={on} onSubSlot={onSubSlot} />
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
          <span className={styles.lbl}>리포트 버튼</span>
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
          className={styles.row}
          role="switch"
          aria-checked={layerStyles.mapRotate}
          onClick={() =>
            onLayerStylesChange({ ...layerStyles, mapRotate: !layerStyles.mapRotate })
          }
        >
          <span className={styles.lbl}>지도 회전·기울기</span>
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
            45일 이하 단기 폐업·축제 부스는 집계와 지도에 포함됩니다. 인허가 기준이라 실제 영업 수와
            다를 수 있습니다.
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
          topSlot={
            <LayerStylePreview
              target={activeStyleTarget}
              layerStyles={layerStyles}
              dongSequential={dongSequential}
            />
          }
          onClose={() => {
            setStyleTarget(null);
            onMobileOpenChange(false);
          }}
        >
          <div key={activeStyleTarget} className={styles.mobilePane}>
            <LayerStyleContent
              target={activeStyleTarget}
              layerStyles={layerStyles}
              layers={layers}
              dongSequential={dongSequential}
              onChange={onLayerStylesChange}
              mobile
            />
          </div>
        </BottomSheet>
      );
    }
    return (
      <BottomSheet
        id="layer-panel"
        title="지도 레이어"
        variant="layer"
        headerActions={resetButton}
        onClose={() => {
          setStyleTarget(null);
          onMobileOpenChange(false);
        }}
      >
        <div key="layers-root" className={`${styles.mobileBody} ${styles.mobilePane}`}>
          {sections}
        </div>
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
  rankLabel,
  onOpenRank,
}: {
  activeCount: number;
  layerOpen: boolean;
  onOpenLayers: () => void;
  showRank: boolean;
  rankOpen: boolean;
  rankTopName?: string;
  rankLabel?: string;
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
          <BarChart3 aria-hidden="true" />
          <span className={styles.mobRankLabel}>
            {rankLabel ?? (rankTopName ? `순위 · ${rankTopName}` : "리포트")}
          </span>
        </button>
      )}
    </div>
  );
}

export default memo(LayerPanel);
