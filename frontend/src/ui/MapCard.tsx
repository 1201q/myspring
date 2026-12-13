import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { X } from "lucide-react";
import styles from "./MapCard.module.css";
import { holdMobileSlot } from "./mobileSlot";

export type CardPoint = { x: number; y: number };

type Props = {
  icon: LucideIcon;
  /** Layer name and time, e.g. "동별 증감 · 2026.08 – 2026.10". */
  layer: string;
  title: string;
  sub?: string;
  /** Pointer position in map coordinates. */
  point: CardPoint;
  /** Pinned cards stay put, take clicks, and close with × / Escape / a press outside. */
  pinned?: boolean;
  onClose?: () => void;
  children: ReactNode;
};

const GAP = 14;

/**
 * Place card next to the map (design system: MapCard). Hovering shows a 240px preview that
 * follows the pointer; pressing pins a 280px card. Below 760px only pinned cards show, full
 * width above the playback bar.
 */
export default function MapCard({
  icon: Icon,
  layer,
  title,
  sub,
  point,
  pinned,
  onClose,
  children,
}: Props) {
  const root = useRef<HTMLElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);
  useEffect(() => (pinned ? holdMobileSlot() : undefined), [pinned]);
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
  const w = pinned ? 280 : 240;
  const left = point.x + GAP + w > width - 8 ? Math.max(8, point.x - GAP - w) : point.x + GAP;
  const below = point.y < height / 2;
  return (
    <article
      ref={root}
      className={`${styles.card}${pinned ? ` ${styles.pinned}` : ""} dn-glass-strong`}
      aria-label={`${title} ${layer}`}
      role={pinned ? "dialog" : "tooltip"}
      style={{
        left,
        top: below ? point.y + GAP : undefined,
        bottom: below ? undefined : height - point.y + GAP,
      }}
    >
      <div className={styles.top}>
        <Icon aria-hidden="true" />
        <span>{layer}</span>
        {pinned && onClose && (
          <button type="button" className="dn-iconbtn" aria-label="카드 닫기" onClick={onClose}>
            <X aria-hidden="true" />
          </button>
        )}
      </div>
      <h3 className={styles.title}>
        {title}
        {sub && <small>{sub}</small>}
      </h3>
      {children}
      {!pinned && onClose !== undefined && <span className={styles.hint}>눌러서 고정</span>}
    </article>
  );
}
