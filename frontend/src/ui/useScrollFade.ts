import { useEffect } from "react";
import type { RefObject } from "react";

/**
 * Toggles `is-scrolled` and `is-scroll-end` on a scrollable element to drive the
 * `.dn-scroll-fade` mask without triggering React re-renders.
 */
export function useScrollFade(
  ref: RefObject<HTMLElement | null>,
  deps: readonly unknown[] = [],
) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const sync = () => {
      const scrolled = el.scrollTop > 1;
      const atEnd = el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
      el.classList.toggle("is-scrolled", scrolled);
      el.classList.toggle("is-scroll-end", atEnd);
    };
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    const mutation = new MutationObserver(sync);
    mutation.observe(el, { childList: true, subtree: true });
    el.addEventListener("scroll", sync, { passive: true });
    return () => {
      observer.disconnect();
      mutation.disconnect();
      el.removeEventListener("scroll", sync);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref, ...deps]);
}
