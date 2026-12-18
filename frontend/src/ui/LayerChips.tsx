import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ListOrdered } from "lucide-react";
import BottomSheet from "./BottomSheet";
import type { LayerKey, LayerState } from "./layers";
import { FILL_KEYS, LAYER_ICON, LAYER_LABEL } from "./layers";
import styles from "./LayerChips.module.css";
import { useIsMobile } from "./useIsMobile";

export type ChipKey = "fill" | "commercialRent" | "subway" | "poi" | "display";

const CHIP_TITLE: Record<ChipKey, string> = {
  fill: "지도 칠하기",
  commercialRent: "상권·임대료",
  subway: "지하철",
  poi: "주변 시설",
  display: "표시",
};

const POI_ITEMS: { key: LayerKey; label: string; color: string }[] = [
  { key: "schools", label: "학교", color: "var(--poi-school)" },
  { key: "hospitals", label: "종합병원", color: "var(--poi-hospital)" },
  { key: "markets", label: "전통시장", color: "var(--poi-market)" },
  ...(import.meta.env.DEV
    ? [{ key: "culture" as const, label: "문화시설", color: "var(--poi-culture)" }]
    : []),
];

type Props = {
  layers: LayerState;
  onToggle: (key: LayerKey) => void;
  openChip: ChipKey | null;
  onOpenChipChange: (chip: ChipKey | null) => void;
  /** 활성 칠하기 칩 표시 글자(예: "동별 · 순증", "인구 · 격자"). */
  fillLabel?: string;
  /** 활성 상권·임대료 칩 표시 글자(예: "상권 · 임대료"). */
  commercialRentLabel?: string;
  /** 지하철 역별 승하차 원 켜짐 여부. */
  subwayRidershipOn?: boolean;
  /** 각 레이어의 하위 선택을 포털할 컨테이너 참조 콜백. */
  onSubSlot: (key: LayerKey, el: HTMLDivElement | null) => void;
  /** 모바일: 칩 줄 끝 '순위' 칩 클릭 시 모바일 순위 시트를 엽니다. */
  mobileRankOpen?: boolean;
  onOpenMobileRank?: () => void;
};

/** 위 줄 레이어 칩 5개 + 팝오버 메뉴(모바일은 BottomSheet). */
export default function LayerChips({
  layers,
  onToggle,
  openChip,
  onOpenChipChange,
  fillLabel,
  commercialRentLabel,
  subwayRidershipOn,
  onSubSlot,
  mobileRankOpen,
  onOpenMobileRank,
}: Props) {
  const mobile = useIsMobile();
  const stripRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const chipRefs = useRef<Partial<Record<ChipKey, HTMLButtonElement | null>>>({});
  const dragRef = useRef<{
    id: number;
    startX: number;
    startLeft: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  const menuId = useId();

  const activeFill = FILL_KEYS.find((k) => layers[k]) ?? null;
  const poiCount = POI_ITEMS.filter((item) => layers[item.key]).length;
  const displayChanged = layers.temporary || !layers.rank;

  const syncFade = useCallback(() => {
    const el = stripRef.current;
    if (!el) return;
    el.dataset.fadeLeft = el.scrollLeft > 2 ? "true" : "false";
    el.dataset.fadeRight = el.scrollLeft + el.clientWidth < el.scrollWidth - 2 ? "true" : "false";
  }, []);

  useEffect(() => {
    const el = stripRef.current;
    if (!el) return;
    syncFade();
    const onWheel = (event: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth) return;
      if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
        event.preventDefault();
        el.scrollLeft += event.deltaY;
      }
    };
    const observer = new ResizeObserver(syncFade);
    observer.observe(el);
    el.addEventListener("scroll", syncFade, { passive: true });
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", syncFade);
      el.removeEventListener("wheel", onWheel);
    };
  }, [syncFade]);

  useEffect(() => {
    syncFade();
  }, [syncFade, mobile, fillLabel, commercialRentLabel, subwayRidershipOn, poiCount, layers.rank]);

  const updatePlace = useCallback(() => {
    if (!openChip || mobile) {
      setPlace(null);
      return;
    }
    const anchor = chipRefs.current[openChip];
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const menuWidth = openChip === "poi" || openChip === "fill" ? 252 : 228;
    setPlace({
      left: Math.max(10, Math.min(rect.left, window.innerWidth - menuWidth - 10)),
      top: rect.bottom + 8,
    });
  }, [openChip, mobile]);

  useLayoutEffect(() => {
    if (!openChip || mobile) {
      // oxlint-disable-next-line react/set-state-in-effect
      setPlace(null);
      return;
    }
    const anchor = chipRefs.current[openChip];
    if (anchor) {
      const rect = anchor.getBoundingClientRect();
      const menuWidth = openChip === "poi" || openChip === "fill" ? 252 : 228;
      setPlace({
        left: Math.max(10, Math.min(rect.left, window.innerWidth - menuWidth - 10)),
        top: rect.bottom + 8,
      });
    }
  }, [openChip, mobile]);

  useEffect(() => {
    if (!openChip || mobile) return;
    const onPointerDown = (event: PointerEvent) => {
      const path = event.composedPath();
      if (menuRef.current && path.includes(menuRef.current)) return;
      if (stripRef.current && path.includes(stripRef.current)) return;
      // Select 내부 포털 메뉴(.dn-menu) 클릭 시 칩 메뉴가 닫히지 않게 유지합니다.
      if (
        event.target instanceof Element &&
        event.target.closest('[role="menu"].dn-menu')
      ) {
        return;
      }
      onOpenChipChange(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onOpenChipChange(null);
        chipRefs.current[openChip]?.focus();
      }
    };
    const onScrollOrResize = () => updatePlace();
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onScrollOrResize);
    const strip = stripRef.current;
    strip?.addEventListener("scroll", onScrollOrResize);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onScrollOrResize);
      strip?.removeEventListener("scroll", onScrollOrResize);
    };
  }, [openChip, mobile, onOpenChipChange, updatePlace]);

  const subRefs = useMemo(() => {
    const keys: LayerKey[] = [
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
    return Object.fromEntries(
      keys.map((key) => [key, (el: HTMLDivElement | null) => onSubSlot(key, el)]),
    ) as Record<LayerKey, (el: HTMLDivElement | null) => void>;
  }, [onSubSlot]);

  const toggleChip = (chip: ChipKey) => {
    onOpenChipChange(openChip === chip ? null : chip);
  };

  const renderMenuContent = (chip: ChipKey) => {
    if (chip === "fill") {
      return (
        <>
          <div className="dn-menu-sec">
            <span>지도 칠하기</span>
            <span>하나만</span>
          </div>
          <div role="radiogroup" aria-label="지도 칠하기">
            {FILL_KEYS.map((key) => {
              const Icon = LAYER_ICON[key];
              const checked = layers[key];
              return (
                <div key={key}>
                  <button
                    type="button"
                    className="dn-menu-item"
                    role="menuitemradio"
                    aria-checked={checked}
                    onClick={() => onToggle(key)}
                  >
                    <span className="dn-box is-radio" aria-hidden="true" />
                    <Icon width={15} height={15} strokeWidth={1.75} aria-hidden="true" />
                    <span>{LAYER_LABEL[key]}</span>
                  </button>
                  {checked && (key === "dong" || key === "population") && (
                    <div className="dn-menu-sub" ref={subRefs[key]} />
                  )}
                </div>
              );
            })}
          </div>
        </>
      );
    }

    if (chip === "commercialRent") {
      return (
        <>
          <div className="dn-rowctl">
            <span id="lc-rent-label">상권·임대료 표시</span>
            <button
              type="button"
              role="switch"
              className="dn-switch"
              aria-checked={layers.commercialRent}
              aria-labelledby="lc-rent-label"
              onClick={() => onToggle("commercialRent")}
            />
          </div>
          {layers.commercialRent && (
            <>
              <div className="dn-menu-div" />
              <div className={styles["lc-panel"]} ref={subRefs.commercialRent} />
            </>
          )}
        </>
      );
    }

    if (chip === "subway") {
      return (
        <>
          <div className="dn-rowctl">
            <span id="lc-subway-label">지하철 노선</span>
            <button
              type="button"
              role="switch"
              className="dn-switch"
              aria-checked={layers.subway}
              aria-labelledby="lc-subway-label"
              onClick={() => onToggle("subway")}
            />
          </div>
          {layers.subway && (
            <>
              <div className="dn-menu-div" />
              <div className={styles["lc-panel"]} ref={subRefs.subway} />
            </>
          )}
        </>
      );
    }

    if (chip === "poi") {
      return (
        <>
          <div className="dn-menu-sec">
            <span>주변 시설</span>
            <span>여러 개</span>
          </div>
          {POI_ITEMS.map(({ key, label, color }) => {
            const checked = layers[key];
            return (
              <div
                key={key}
                className={styles["lc-poi-group"]}
                data-open={checked ? "true" : undefined}
              >
                <button
                  type="button"
                  className="dn-menu-item"
                  role="menuitemcheckbox"
                  aria-checked={checked}
                  onClick={() => onToggle(key)}
                >
                  <span className="dn-box" aria-hidden="true" />
                  <span className="sw" style={{ background: color }} aria-hidden="true" />
                  <span>{label}</span>
                </button>
                {checked && <div className="dn-menu-sub" ref={subRefs[key]} />}
              </div>
            );
          })}
        </>
      );
    }

    return (
      <>
        <div className="dn-rowctl">
          <span id="lc-temp-label">한시·단기 업소 포함</span>
          <button
            type="button"
            role="switch"
            className="dn-switch"
            aria-checked={layers.temporary}
            aria-labelledby="lc-temp-label"
            onClick={() => onToggle("temporary")}
          />
        </div>
        <div className="dn-rowctl">
          <span id="lc-rank-label">순위 버튼</span>
          <button
            type="button"
            role="switch"
            className="dn-switch"
            aria-checked={layers.rank}
            aria-labelledby="lc-rank-label"
            onClick={() => onToggle("rank")}
          />
        </div>
        <p className="dn-menu-note">45일 이하 단기 폐업·축제 부스는 집계와 지도에 포함됩니다.</p>
      </>
    );
  };

  const onStripPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    suppressClickRef.current = false;
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    const el = stripRef.current;
    if (!el) return;
    dragRef.current = {
      id: event.pointerId,
      startX: event.clientX,
      startLeft: el.scrollLeft,
      moved: false,
    };
  };

  const onStripPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const el = stripRef.current;
    if (!drag || !el || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    if (!drag.moved && Math.abs(dx) > 5) {
      drag.moved = true;
      el.setPointerCapture(event.pointerId);
    }
    if (drag.moved) {
      el.scrollLeft = drag.startLeft - dx;
    }
  };

  const onStripPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    const el = stripRef.current;
    if (!drag || drag.id !== event.pointerId) return;
    if (drag.moved && el?.hasPointerCapture(event.pointerId)) {
      el.releasePointerCapture(event.pointerId);
    }
    suppressClickRef.current = drag.moved;
    dragRef.current = null;
  };

  const onStripClickCapture = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (!suppressClickRef.current) return;
    suppressClickRef.current = false;
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <div className={styles["lc-wrap"]}>
      <div
        ref={stripRef}
        className={styles["lc-strip"]}
        role="toolbar"
        aria-label="지도 레이어"
        onPointerDown={onStripPointerDown}
        onPointerMove={onStripPointerMove}
        onPointerUp={onStripPointerEnd}
        onPointerCancel={onStripPointerEnd}
        onClickCapture={onStripClickCapture}
      >
        <button
          ref={(el) => {
            chipRefs.current.fill = el;
          }}
          type="button"
          className={`dn-chip${activeFill ? " is-on" : ""}`}
          aria-haspopup={mobile ? "dialog" : "menu"}
          aria-expanded={openChip === "fill"}
          aria-controls={openChip === "fill" ? menuId : undefined}
          onClick={() => toggleChip("fill")}
        >
          <span>{activeFill ? fillLabel || LAYER_LABEL[activeFill] : "배경 지도"}</span>
          <ChevronDown aria-hidden="true" />
        </button>

        <button
          ref={(el) => {
            chipRefs.current.commercialRent = el;
          }}
          type="button"
          className={`dn-chip${layers.commercialRent ? " is-on" : ""}`}
          aria-haspopup={mobile ? "dialog" : "menu"}
          aria-expanded={openChip === "commercialRent"}
          aria-controls={openChip === "commercialRent" ? menuId : undefined}
          onClick={() => toggleChip("commercialRent")}
        >
          <span>{layers.commercialRent ? commercialRentLabel || "상권 · 임대료" : "상권·임대료"}</span>
          <ChevronDown aria-hidden="true" />
        </button>

        <button
          ref={(el) => {
            chipRefs.current.subway = el;
          }}
          type="button"
          className={`dn-chip${layers.subway ? " is-on" : ""}`}
          aria-haspopup={mobile ? "dialog" : "menu"}
          aria-expanded={openChip === "subway"}
          aria-controls={openChip === "subway" ? menuId : undefined}
          onClick={() => toggleChip("subway")}
        >
          <span>{layers.subway && subwayRidershipOn ? "지하철 · 승하차" : "지하철"}</span>
          <ChevronDown aria-hidden="true" />
        </button>

        <button
          ref={(el) => {
            chipRefs.current.poi = el;
          }}
          type="button"
          className={`dn-chip${poiCount > 0 ? " is-on" : ""}`}
          aria-haspopup={mobile ? "dialog" : "menu"}
          aria-expanded={openChip === "poi"}
          aria-controls={openChip === "poi" ? menuId : undefined}
          onClick={() => toggleChip("poi")}
        >
          <span>주변 시설</span>
          {poiCount > 0 && <span className="cnt dn-num">{poiCount}</span>}
          <ChevronDown aria-hidden="true" />
        </button>

        <button
          ref={(el) => {
            chipRefs.current.display = el;
          }}
          type="button"
          className={`dn-chip${displayChanged ? " is-on" : ""}`}
          aria-haspopup={mobile ? "dialog" : "menu"}
          aria-expanded={openChip === "display"}
          aria-controls={openChip === "display" ? menuId : undefined}
          onClick={() => toggleChip("display")}
        >
          <span>표시</span>
          <ChevronDown aria-hidden="true" />
        </button>

        {mobile && layers.rank && onOpenMobileRank && (
          <button
            type="button"
            className={`dn-chip ${styles["lc-mobile-rank"]}${mobileRankOpen ? " is-on" : ""}`}
            aria-haspopup="dialog"
            aria-expanded={mobileRankOpen}
            onClick={() => {
              onOpenChipChange(null);
              onOpenMobileRank();
            }}
          >
            <ListOrdered aria-hidden="true" />
            <span>순위</span>
          </button>
        )}
      </div>

      {openChip &&
        !mobile &&
        place &&
        createPortal(
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-label={CHIP_TITLE[openChip]}
            className={`${styles["lc-pop"]} dn-menu${openChip === "poi" || openChip === "fill" ? " is-wide" : ""}`}
            style={{ left: place.left, top: place.top }}
          >
            {renderMenuContent(openChip)}
          </div>,
          document.body,
        )}

      {openChip && mobile && (
        <BottomSheet
          id={menuId}
          title={CHIP_TITLE[openChip]}
          onClose={() => onOpenChipChange(null)}
        >
          <div className={styles["lc-mobile-menu"]}>{renderMenuContent(openChip)}</div>
        </BottomSheet>
      )}
    </div>
  );
}
