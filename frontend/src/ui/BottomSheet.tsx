import { useEffect, useLayoutEffect, useRef } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import styles from "./BottomSheet.module.css";

type Props = {
  title: string;
  onClose: () => void;
  children: ReactNode;
  id?: string;
  flush?: boolean;
};

/**
 * Phone sheet from the bottom edge (design system: ScreenMobile). Everything that opens on a
 * phone — layers, rankings, region and category choices — opens here, one at a time, over a scrim.
 */
export default function BottomSheet({ title, onClose, children, id, flush }: Props) {
  const root = useRef<HTMLElement>(null);
  const close = useRef(onClose);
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
      <div className={styles.scrim} onClick={onClose} aria-hidden="true" />
      <section
        ref={root}
        id={id}
        className={styles.sheet}
        role="dialog"
        aria-modal="true"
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
          <span className={styles.grab} aria-hidden="true" />
          <h2>{title}</h2>
          <button type="button" className="dn-iconbtn" aria-label="닫기" onClick={onClose}>
            <X aria-hidden="true" />
          </button>
        </div>
        <div className={flush ? styles.bodyFlush : `${styles.body} dn-scroll`}>{children}</div>
      </section>
    </>,
    document.body,
  );
}
