import { useEffect, useRef, useState } from "react";

export const DEFAULT_DELAY_MS = 300;
export const DEFAULT_MIN_HOLD_MS = 400;

export type DelayedLoadingState = {
  visible: boolean;
  shownAt: number | null;
};

/**
 * Pure transition planner for the 300ms delay / 400ms minimum-hold loading rule (design system v4: States).
 * - If loading starts while hidden: schedule show after delayMs.
 * - If loading ends while visible before minHoldMs elapsed: hold for remaining ms, then hide.
 * - If loading ends while visible after minHoldMs elapsed: hide immediately.
 */
export function planDelayedLoading(
  state: DelayedLoadingState,
  loading: boolean,
  now: number,
  delayMs = DEFAULT_DELAY_MS,
  minHoldMs = DEFAULT_MIN_HOLD_MS,
): { action: "none" } | { action: "hide-now" } | { action: "schedule-show" | "schedule-hide"; waitMs: number } {
  if (loading) {
    if (state.visible) return { action: "none" };
    return { action: "schedule-show", waitMs: delayMs };
  }
  if (!state.visible) return { action: "none" };
  const elapsed = state.shownAt === null ? minHoldMs : Math.max(0, now - state.shownAt);
  const remaining = minHoldMs - elapsed;
  if (remaining <= 0) return { action: "hide-now" };
  return { action: "schedule-hide", waitMs: remaining };
}

/**
 * Delays showing a loading indicator by 300ms to prevent flicker on fast loads,
 * and once shown holds it for at least 400ms so it doesn't flash.
 */
export function useDelayedLoading(
  loading: boolean,
  delayMs = DEFAULT_DELAY_MS,
  minHoldMs = DEFAULT_MIN_HOLD_MS,
): boolean {
  const [visible, setVisible] = useState(false);
  const shownAtRef = useRef<number | null>(null);
  const visibleRef = useRef(false);

  useEffect(() => {
    const plan = planDelayedLoading(
      { visible: visibleRef.current, shownAt: shownAtRef.current },
      loading,
      Date.now(),
      delayMs,
      minHoldMs,
    );
    if (plan.action === "none") return;
    if (plan.action === "hide-now") {
      visibleRef.current = false;
      shownAtRef.current = null;
      const timer = window.setTimeout(() => setVisible(false), 0);
      return () => window.clearTimeout(timer);
    }
    const timer = window.setTimeout(() => {
      if (plan.action === "schedule-show") {
        visibleRef.current = true;
        shownAtRef.current = Date.now();
        setVisible(true);
      } else {
        visibleRef.current = false;
        shownAtRef.current = null;
        setVisible(false);
      }
    }, plan.waitMs);
    return () => window.clearTimeout(timer);
  }, [loading, delayMs, minHoldMs]);

  return visible;
}
