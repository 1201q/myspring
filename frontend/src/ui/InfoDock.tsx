import { memo } from "react";
import type { DockKey } from "./layers";
import { DOCK_LABEL, LEGEND_TAB_LABEL } from "./layers";
import { LegendMenuContext } from "./legendMenu";
import styles from "./InfoDock.module.css";
import { slidingIndicator } from "../lib/slidingIndicator";

type Props = {
  tabs: DockKey[];
  active: DockKey;
  onTab: (key: DockKey) => void;
  /** Opens the corresponding LayerChip menu for the active legend layer. */
  onOpenLayerMenu?: (key: DockKey) => void;
  /** True when the desktop rank sheet is open, shifting the legend right to x=340px. */
  rankOpen?: boolean;
  /** Receives the body element; each layer's owner portals its legend into it. */
  bodyRef: (el: HTMLDivElement | null) => void;
};

/**
 * Frameless bottom-left Legend (design system v2: Legend).
 * Renders halo-stroked text directly on the map with pointer-events passthrough except for
 * tabs, title trigger, info popover, and zoom hint button.
 */
function InfoDock({
  tabs,
  active,
  onTab,
  onOpenLayerMenu,
  rankOpen,
  bodyRef,
}: Props) {
  const openActiveMenu = onOpenLayerMenu ? () => onOpenLayerMenu(active) : null;
  return (
    <section
      className={styles.legend}
      data-rank-open={rankOpen ? "true" : undefined}
      aria-label="범례"
    >
      {tabs.length > 1 && (
        <div ref={slidingIndicator} className={styles.tabs} role="tablist" aria-label="켜진 레이어 범례">
          {tabs.map((key) => (
            <button
              type="button"
              role="tab"
              key={key}
              id={`legend-tab-${key}`}
              aria-selected={key === active}
              aria-controls="legend-body"
              onClick={() => onTab(key)}
            >
              {LEGEND_TAB_LABEL[key] ?? DOCK_LABEL[key]}
            </button>
          ))}
        </div>
      )}
      <LegendMenuContext.Provider value={openActiveMenu}>
        <div
          id="legend-body"
          className={styles.body}
          role="tabpanel"
          aria-labelledby={tabs.length > 1 ? `legend-tab-${active}` : undefined}
          ref={bodyRef}
        />
      </LegendMenuContext.Provider>
    </section>
  );
}

export default memo(InfoDock);
