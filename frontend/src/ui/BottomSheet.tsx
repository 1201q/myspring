import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, X } from "lucide-react";
import styles from "./BottomSheet.module.css";
import { useScrollFade } from "./useScrollFade";

type Props = {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  id?: string;
  flush?: boolean;
  scrim?: boolean;
  variant?: "default" | "layer";
  headerActions?: ReactNode;
  onBack?: () => void;
  backLabel?: string;
};

/**
 * Phone sheet from the bottom edge (design system: ScreenMobile / BottomSheet).
 * Everything that opens on a phone opens here, one at a time. The layer sheet omits the scrim
 * so the map remains visible above it and toggles between 54% and 78% height via its grab button.
 */
export default function BottomSheet({
  title,
  subtitle,
  onClose,
  children,
  id,
  flush,
  scrim = true,
  variant = "default",
  headerActions,
  onBack,
  backLabel,
}: Props) {
  const root = useRef<HTMLElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [tall, setTall] = useState(false);
  const close = useRef(onClose);
  const isLayer = variant === "layer";

  useScrollFade(bodyRef, [isLayer, tall, flush]);

  useEffect(() => {
    close.current = onClose;
  }, [onClose]);
  useLayoutEffect(() => {
    root.current?.querySelector<HTMLElement>("button, [tabindex]")?.focus();
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  // Swipe down on the grab handle or head to close.
  const start = useRef<number | null>(null);
  return createPortal(
    <>
      {scrim && <div className={styles.scrim} onClick={onClose} aria-hidden="true" />}
      <section
        ref={root}
        id={id}
        className={`${styles.sheet}${isLayer ? ` ${styles.isLayer}` : ""}${isLayer && tall ? ` ${styles.isTall}` : ""}`}
        role="dialog"
        aria-modal={scrim ? "true" : "false"}
        aria-label={title}
      >
        <div
          className={styles.head}
          onPointerDown={(event) => {
            start.current = event.clientY;
          }}
          onPointerUp={(event) => {
            if (start.current !== null && event.clientY - start.current > 40) onClose();
            start.current = null;
          }}
        >
          {isLayer ? (
            <button
              type="button"
              className={styles.grabBtn}
              aria-label={tall ? "시트 줄이기" : "시트 펼치기"}
              onClick={() => setTall((v) => !v)}
            >
              <i className={styles.grab} aria-hidden="true" />
            </button>
          ) : (
            <span className={styles.grab} aria-hidden="true" />
          )}
          {onBack && (
            <button
              type="button"
              className={`dn-iconbtn ${styles.backBtn}`}
              aria-label={backLabel ?? "레이어 목록으로 돌아가기"}
              onClick={onBack}
            >
              <ArrowLeft aria-hidden="true" />
            </button>
          )}
          <div className={styles.titleGroup}>
            {subtitle && <small className="dn-num">{subtitle}</small>}
            <h2>{title}</h2>
          </div>
          <div className={styles.acts}>
            {headerActions}
            <button type="button" className="dn-iconbtn" aria-label="닫기" onClick={onClose}>
              <X aria-hidden="true" />
            </button>
          </div>
        </div>
        <div
          ref={bodyRef}
          className={flush ? styles.bodyFlush : `${styles.body} dn-scroll dn-scroll-fade`}
        >
          {children}
        </div>
      </section>
    </>,
    document.body,
  );
}
