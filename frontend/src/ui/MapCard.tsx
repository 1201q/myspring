import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { X } from "lucide-react";
import styles from "./MapCard.module.css";
import { holdMobileSlot } from "./mobileSlot";
import { claimPinnedPopup } from "./mapPopupFocus";
import { popupLeft, POPUP_WIDTH, GAP } from "./popupPosition";
import type { PoiShape } from "./layerStyles";
import PoiShapeIcon from "./PoiShapeIcon";
import { useScrollFade } from "./useScrollFade";

export type CardPoint = { x: number; y: number };

type Props = {
  icon: LucideIcon;
  /** Layer name and time, e.g. "동별 증감 · 2026.08 – 2026.10". */
  layer: string;
  title: string;
  sub?: string;
  swatch?: string;
  swatchShape?: PoiShape;
  /** Pointer position in map coordinates. */
  point: CardPoint;
  /** Pinned cards stay put, take clicks, and close with × / Escape / a press outside. */
  pinned?: boolean;
  onClose?: () => void;
  children?: ReactNode;
};

/**
 * The card follows the pointer until pinned, keeping the same width.
 * On phones only pinned cards show, full width above the playback bar.
 */
export default function MapCard({
  icon: Icon,
  layer,
  title,
  sub,
  swatch,
  swatchShape,
  point,
  pinned,
  onClose,
  children,
}: Props) {
  const root = useRef<HTMLElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useScrollFade(bodyRef, [title, sub, pinned]);
  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [title, sub]);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);
  useEffect(() => (pinned ? holdMobileSlot() : undefined), [pinned]);
  useEffect(() => (pinned ? claimPinnedPopup(() => close.current?.()) : undefined), [pinned]);
  useEffect(() => {
    if (!pinned) return;
    const outside = (event: PointerEvent) => {
      if (root.current && !event.composedPath().includes(root.current)) close.current?.();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close.current?.();
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [pinned]);
  const width = typeof window === "undefined" ? 1280 : window.innerWidth;
  const height = typeof window === "undefined" ? 800 : window.innerHeight;
  const left = popupLeft(point.x, POPUP_WIDTH, width);
  const below = point.y < height / 2;
  // A tall detail card can exceed the space above or below the pointer.
  const available = (below ? height - point.y : point.y) - GAP - 8;
  return (
    <article
      ref={root}
      className={`${styles.surface} ${styles.card}${pinned ? ` ${styles.pinned}` : ""} dn-raised`}
      aria-label={`${title} ${layer}`}
      inert={!pinned}
      role={pinned ? "dialog" : "tooltip"}
      style={{
        left,
        top: below ? point.y + GAP : undefined,
        bottom: below ? undefined : height - point.y + GAP,
        translate: below
          ? `0 min(0px, calc(${available}px - 100%))`
          : `0 max(0px, calc(100% - ${available}px))`,
      }}
    >
      <div className={styles.top}>
        <Icon aria-hidden="true" />
        <span>{layer}</span>
        {onClose && (
          <button
            type="button"
            className={`dn-iconbtn ${styles.close}`}
            aria-label="카드 닫기"
            onClick={onClose}
          >
            <X aria-hidden="true" />
          </button>
        )}
      </div>
      <div ref={bodyRef} className={`${styles.body} dn-scroll dn-scroll-fade`}>
        <h3 className={styles.title}>
          {swatch &&
            (swatchShape ? (
              <span className={styles.swatchShape} aria-hidden="true">
                <PoiShapeIcon shape={swatchShape} color={swatch} size={12} />
              </span>
            ) : (
              <i aria-hidden="true" className={styles.swatch} style={{ backgroundColor: swatch }} />
            ))}
          {title}
          {sub && <small>{sub}</small>}
        </h3>
        {children}
      </div>
    </article>
  );
}
