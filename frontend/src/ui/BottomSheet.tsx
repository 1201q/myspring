import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, X } from "lucide-react";
import styles from "./BottomSheet.module.css";
import { restoreUrl } from "../lib/syncUrl";
import { manageSheetFocus } from "./sheetFocus";
import { useScrollFade } from "./useScrollFade";

type Props = {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  id?: string;
  flush?: boolean;
  scrim?: boolean;
  fixedHeight?: boolean;
  variant?: "default" | "layer";
  headerActions?: ReactNode;
  topSlot?: ReactNode;
  onBack?: () => void;
  /** Optional handler for browser/Android Back when a sheet has its own inline back UI. */
  onHistoryBack?: () => void;
  /** Current drilldown depth (0 = root, 1 = 2nd level, 2 = 3rd level). Defaults to 1 if onBack is set, else 0. */
  historyDepth?: number;
  backLabel?: string;
  /** Overlay the header over flush hero art at top scroll, fading into solid surface on scroll. */
  overlayHeader?: boolean;
};

type DragState = {
  pointerId: number;
  startY: number;
  lastY: number;
  lastT: number;
  dy: number;
  velocity: number;
  moved: boolean;
};

const CLOSE_MS = 220;
const SNAP_MS = 260;
const SHEET_EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
const CLOSE_EASE = "cubic-bezier(0.32, 0.72, 0, 1)";

let sheetHistorySeq = 0;
let activeSheetToken: number | null = null;
let pushedDepth = 0;
let lastSheetDepth = 0;
let pendingHistoryBack: number | null = null;
let ignoreProgrammaticPops = 0;
let popGuardInstalled = false;
let stepBackFromPop = false;

function ensurePopGuard() {
  if (popGuardInstalled || typeof window === "undefined") return;
  popGuardInstalled = true;
  window.addEventListener(
    "popstate",
    (event) => {
      restoreUrl();
      if (ignoreProgrammaticPops > 0) {
        ignoreProgrammaticPops -= 1;
        event.stopImmediatePropagation();
      }
    },
    true,
  );
}

function pushSheetMarker(token: number, depth: number) {
  const baseState =
    window.history.state && typeof window.history.state === "object"
      ? (window.history.state as Record<string, unknown>)
      : {};
  window.history.pushState({ ...baseState, __dnSheet: token, __dnDepth: depth }, "");
}

function programmaticHistoryGo(delta: number) {
  if (typeof window === "undefined" || delta === 0) return;
  ensurePopGuard();
  ignoreProgrammaticPops += 1;
  window.history.go(delta);
}

/**
 * Phone sheet from the bottom edge (design system: ScreenMobile / BottomSheet).
 * Supports GPU-composited ref-driven drag-to-dismiss on the handle/header and smooth enter/exit transitions.
 */
export default function BottomSheet({
  title,
  subtitle,
  onClose,
  children,
  id,
  flush,
  scrim = true,
  fixedHeight = false,
  variant = "default",
  headerActions,
  topSlot,
  onBack,
  onHistoryBack,
  historyDepth,
  backLabel,
  overlayHeader = false,
}: Props) {
  const sheetRef = useRef<HTMLElement>(null);
  const scrimRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const closingRef = useRef(false);
  const closeTimerRef = useRef<number | null>(null);
  const snapTimerRef = useRef<number | null>(null);
  const [tall, setTall] = useState(true);
  const closeRef = useRef(onClose);
  const effectiveBack = onHistoryBack ?? onBack;
  const backRef = useRef(effectiveBack);
  const effectiveDepth = historyDepth ?? (effectiveBack ? 1 : 0);
  const isLayer = variant === "layer";

  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    body.scrollTop = 0;
    for (const scroller of body.querySelectorAll<HTMLElement>(".dn-scroll:not([data-preserve-scroll])")) {
      scroller.scrollTop = 0;
    }
  }, [title, subtitle, effectiveDepth]);

  useScrollFade(bodyRef, [isLayer, tall, fixedHeight, flush, title, subtitle, effectiveDepth]);

  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    backRef.current = effectiveBack;
  }, [effectiveBack]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
      if (snapTimerRef.current !== null) window.clearTimeout(snapTimerRef.current);
    };
  }, []);

  const animateClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    const sheet = sheetRef.current;
    const backdrop = scrimRef.current;
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (!sheet || reduced) {
      closeRef.current();
      return;
    }
    if (snapTimerRef.current !== null) {
      window.clearTimeout(snapTimerRef.current);
      snapTimerRef.current = null;
    }
    sheet.style.transition = `transform ${CLOSE_MS}ms ${CLOSE_EASE}`;
    sheet.style.transform = "translate3d(0, 100%, 0)";
    if (backdrop) {
      backdrop.style.transition = `opacity ${CLOSE_MS - 20}ms ease-out`;
      backdrop.style.opacity = "0";
    }
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      closeRef.current();
    }, CLOSE_MS);
  }, []);

  useLayoutEffect(() => {
    if (sheetRef.current) return manageSheetFocus(sheetRef.current, scrim);
  }, [scrim]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") animateClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [animateClose]);

  // Browser/Android back button steps up through drilldown depth, then closes the bottom sheet.
  // Never calls pushState inside popstate (avoids Chrome's History Manipulation Intervention).
  useEffect(() => {
    if (typeof window === "undefined" || !window.history?.pushState) return;
    ensurePopGuard();
    let closedByPop = false;
    const isHandoff = pendingHistoryBack !== null;
    if (pendingHistoryBack !== null) {
      window.clearTimeout(pendingHistoryBack);
      pendingHistoryBack = null;
    }

    if (
      activeSheetToken === null ||
      (window.history.state as { __dnSheet?: number } | null)?.__dnSheet !== activeSheetToken
    ) {
      const nextToken = ++sheetHistorySeq;
      activeSheetToken = nextToken;
      for (let depth = 0; depth <= effectiveDepth; depth += 1) {
        pushSheetMarker(nextToken, depth);
      }
      pushedDepth = effectiveDepth;
      lastSheetDepth = effectiveDepth;
    } else if (isHandoff) {
      const diff = effectiveDepth - lastSheetDepth;
      if (diff > 0) {
        for (let i = 0; i < diff; i += 1) {
          pushedDepth += 1;
          pushSheetMarker(activeSheetToken, pushedDepth);
        }
      } else if (diff < 0 && !stepBackFromPop && pushedDepth > 0) {
        const backSteps = Math.min(pushedDepth, -diff);
        pushedDepth -= backSteps;
        programmaticHistoryGo(-backSteps);
      }
      stepBackFromPop = false;
      lastSheetDepth = effectiveDepth;
    }

    const token = activeSheetToken;
    const onPopState = () => {
      const state = window.history.state as { __dnSheet?: number; __dnDepth?: number } | null;
      if (state?.__dnSheet === token) {
        pushedDepth = state.__dnDepth ?? 0;
        if (backRef.current) {
          stepBackFromPop = true;
          backRef.current();
          return;
        }
      }
      if (state?.__dnSheet !== token) {
        closedByPop = true;
        activeSheetToken = null;
        pushedDepth = 0;
        animateClose();
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("popstate", onPopState);
      if (
        !closedByPop &&
        activeSheetToken === token &&
        (window.history.state as { __dnSheet?: number } | null)?.__dnSheet === token
      ) {
        const steps = pushedDepth + 1;
        pendingHistoryBack = window.setTimeout(() => {
          pendingHistoryBack = null;
          if (
            activeSheetToken === token &&
            (window.history.state as { __dnSheet?: number } | null)?.__dnSheet === token
          ) {
            activeSheetToken = null;
            pushedDepth = 0;
            programmaticHistoryGo(-steps);
          }
        }, 0);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount/unmount lifecycle only; depth changes handled below
  }, [animateClose]);

  // Sync in-sheet drilldown depth changes (same BottomSheet instance, e.g. report or region sheet).
  useEffect(() => {
    if (typeof window === "undefined" || !window.history?.pushState) return;
    if (activeSheetToken === null) return;
    const diff = effectiveDepth - lastSheetDepth;
    if (diff === 0) {
      stepBackFromPop = false;
      return;
    }
    if (diff > 0) {
      for (let i = 0; i < diff; i += 1) {
        pushedDepth += 1;
        pushSheetMarker(activeSheetToken, pushedDepth);
      }
    } else if (!stepBackFromPop && pushedDepth > 0) {
      const backSteps = Math.min(pushedDepth, -diff);
      pushedDepth -= backSteps;
      programmaticHistoryGo(-backSteps);
    }
    stepBackFromPop = false;
    lastSheetDepth = effectiveDepth;
  }, [effectiveDepth]);

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (closingRef.current || event.button !== 0) return;
    const target = event.target as HTMLElement;
    const btn = target.closest("button");
    if (btn && !btn.hasAttribute("data-grab")) return;

    if (snapTimerRef.current !== null) {
      window.clearTimeout(snapTimerRef.current);
      snapTimerRef.current = null;
    }
    const now = performance.now();
    dragRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      lastY: event.clientY,
      lastT: now,
      dy: 0,
      velocity: 0,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    const sheet = sheetRef.current;
    const backdrop = scrimRef.current;
    if (sheet) {
      sheet.style.animation = "none";
      sheet.style.transition = "none";
    }
    if (backdrop) {
      backdrop.style.animation = "none";
      backdrop.style.transition = "none";
    }
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== event.pointerId || closingRef.current) return;
    const rawDy = event.clientY - d.startY;
    if (Math.abs(rawDy) > 4) d.moved = true;
    const now = performance.now();
    const dt = Math.max(1, now - d.lastT);
    d.velocity = (event.clientY - d.lastY) / dt;
    d.lastY = event.clientY;
    d.lastT = now;

    // Downward: 1:1 finger tracking; upward: gentle rubber-band resistance
    const dy = rawDy >= 0 ? rawDy : Math.max(-24, rawDy * 0.18);
    d.dy = dy;

    const sheet = sheetRef.current;
    const backdrop = scrimRef.current;
    if (sheet) {
      sheet.style.transform = `translate3d(0, ${dy}px, 0)`;
    }
    if (backdrop && dy >= 0) {
      const h = Math.max(180, sheet?.offsetHeight ?? 360);
      backdrop.style.opacity = String(Math.max(0, 1 - dy / h));
    }
  };

  const finishDrag = (event: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    const sheet = sheetRef.current;
    const backdrop = scrimRef.current;
    const h = sheet?.offsetHeight ?? 360;
    const shouldClose =
      !cancelled && d.dy > 0 && (d.dy > Math.min(140, h * 0.3) || (d.dy > 32 && d.velocity > 0.45));

    if (shouldClose) {
      animateClose();
      return;
    }

    // Tap on grab button toggles layer sheet height
    if (!cancelled && !d.moved && isLayer && (event.target as HTMLElement).closest("[data-grab]")) {
      setTall((v) => !v);
    }

    // Snap back smoothly
    if (sheet) {
      sheet.style.transition = `transform ${SNAP_MS}ms ${SHEET_EASE}`;
      sheet.style.transform = "translate3d(0, 0, 0)";
    }
    if (backdrop) {
      backdrop.style.transition = `opacity ${SNAP_MS}ms ease-out`;
      backdrop.style.opacity = "1";
    }
    snapTimerRef.current = window.setTimeout(() => {
      snapTimerRef.current = null;
      if (sheetRef.current && !closingRef.current) {
        sheetRef.current.style.transition = "";
        sheetRef.current.style.transform = "";
      }
      if (scrimRef.current && !closingRef.current) {
        scrimRef.current.style.transition = "";
        scrimRef.current.style.opacity = "";
      }
    }, SNAP_MS);
  };

  return createPortal(
    <>
      {scrim && (
        <div ref={scrimRef} className={styles.scrim} onClick={animateClose} aria-hidden="true" />
      )}
      <section
        ref={sheetRef}
        id={id}
        data-sheet-hero={overlayHeader ? "" : undefined}
        className={`${styles.sheet}${fixedHeight ? ` ${styles.isFixed}` : ""}${isLayer ? ` ${styles.isLayer}` : ""}${isLayer && tall ? ` ${styles.isTall}` : ""}${overlayHeader ? ` ${styles.isOverlayHeader}` : ""}`}
        role="dialog"
        tabIndex={-1}
        aria-modal={scrim ? "true" : "false"}
        aria-label={title}
      >
        <div
          className={styles.head}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={(e) => finishDrag(e, false)}
          onPointerCancel={(e) => finishDrag(e, true)}
        >
          {isLayer ? (
            <button
              type="button"
              data-grab
              className={styles.grabBtn}
              aria-label={tall ? "시트 줄이기" : "시트 펼치기"}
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
            <button type="button" className="dn-iconbtn" aria-label="닫기" onClick={animateClose}>
              <X aria-hidden="true" />
            </button>
          </div>
        </div>
        {topSlot && <div className={styles.topSlot}>{topSlot}</div>}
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
