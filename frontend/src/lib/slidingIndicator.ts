const ACTIVE_SELECTOR =
  ':scope > button[aria-selected="true"], :scope > button[aria-pressed="true"], :scope > button[aria-checked="true"], :scope > button.is-on';

/**
 * React 19 ref callback that tracks the active button inside a tablist or
 * `.dn-seg` segmented control and exposes its geometry via CSS custom
 * properties (`--ind-x`, `--ind-y`, `--ind-w`, `--ind-h`) for a sliding
 * indicator pseudo-element.
 *
 * Sets `data-ind="ready"` for the initial paint (and real container resizes)
 * so there is no entry jump, then promotes to `data-ind="animated"` after the
 * first paint so the very first tab click transitions smoothly.
 */
export function slidingIndicator(el: HTMLElement | null): (() => void) | void {
  if (!el) return;

  let raf1 = 0;
  let raf2 = 0;
  let lastBoxW = -1;
  let lastBoxH = -1;

  const cancelPromote = () => {
    if (raf1) {
      cancelAnimationFrame(raf1);
      raf1 = 0;
    }
    if (raf2) {
      cancelAnimationFrame(raf2);
      raf2 = 0;
    }
  };

  const promoteAfterPaint = () => {
    cancelPromote();
    raf1 = requestAnimationFrame(() => {
      raf1 = 0;
      raf2 = requestAnimationFrame(() => {
        raf2 = 0;
        if (el.dataset.ind === "ready") {
          el.dataset.ind = "animated";
        }
      });
    });
  };

  const update = (disableTransition: boolean) => {
    const active = el.querySelector<HTMLElement>(ACTIVE_SELECTOR);
    if (!active || active.offsetWidth === 0) {
      if (!active) {
        cancelPromote();
        delete el.dataset.ind;
      }
      return;
    }

    if (disableTransition || !el.dataset.ind) {
      el.dataset.ind = "ready";
    }

    el.style.setProperty("--ind-x", `${active.offsetLeft}px`);
    el.style.setProperty("--ind-y", `${active.offsetTop}px`);
    el.style.setProperty("--ind-w", `${active.offsetWidth}px`);
    el.style.setProperty("--ind-h", `${active.offsetHeight}px`);

    if (el.dataset.ind === "ready") {
      promoteAfterPaint();
    }
  };

  lastBoxW = el.offsetWidth;
  lastBoxH = el.offsetHeight;
  update(true);

  const mo = new MutationObserver(() => update(false));
  mo.observe(el, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["aria-selected", "aria-pressed", "aria-checked", "class"],
  });

  const ro = new ResizeObserver(() => {
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    if (w === lastBoxW && h === lastBoxH && el.dataset.ind) return;
    lastBoxW = w;
    lastBoxH = h;
    update(true);
  });
  ro.observe(el);

  return () => {
    cancelPromote();
    mo.disconnect();
    ro.disconnect();
  };
}
