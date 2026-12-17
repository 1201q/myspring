import { ChevronDown, ChevronUp } from "lucide-react";
import { MAP_PALETTE, rgb, type Theme } from "../lib/theme";
import type { DockKey } from "./layers";
import { DOCK_LABEL, LAYER_ICON } from "./layers";
import styles from "./InfoDock.module.css";
import { stackMapPanel } from "./mapPanelStack";

type Props = {
  theme: Theme;
  tabs: DockKey[];
  active: DockKey;
  onTab: (key: DockKey) => void;
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
  /** Receives the body element; each layer's owner portals its legend into it. */
  bodyRef: (el: HTMLDivElement | null) => void;
};

const ramp = (name: string, steps: (string | number)[]) => steps.map((s) => `var(--${name}${s})`);
/** Tiny legend for the collapsed pill. Overlays (지하철, 학교, 문화시설) have none. */
const MINI: Partial<Record<DockKey, string[]>> = {
  dong: ramp("dong-", ["neg-3", "neg-2", "neg-1", "even", "pos-1", "pos-2", "pos-3"]),
  population: ramp("stat-", [1, 2, 3, 4, 5]),
  elevation: ramp("terrain-", [0, 1, 2, 3, 4, 5]),
  landZones: ramp("zone-", [
    "residential",
    "commercial",
    "industrial",
    "green",
    "management",
    "agriculture",
  ]),
};

/**
 * Bottom-right legend dock (design system: InfoDock). One icon tab per layer that is on; the body
 * holds only that layer's legend. It folds into a pill — by hand, or by itself while the layer
 * sheet is open, so the two never overlap.
 */
export default function InfoDock({
  tabs,
  theme,
  active,
  onTab,
  collapsed,
  onCollapsedChange,
  bodyRef,
}: Props) {
  if (collapsed) {
    const mini =
      active === "landPrice" || active === "commercialRent"
        ? MAP_PALETTE[theme][active].map(rgb)
        : MINI[active];
    return (
      <div
        ref={stackMapPanel}
        className={`${styles.pill} dn-glass`}
        role="group"
        aria-label="범례 (접힘)"
      >
        <span className={styles.icons}>
          {tabs.map((key) => {
            const Icon = LAYER_ICON[key];
            return (
              <button
                key={key}
                type="button"
                className={key === active ? styles.on : undefined}
                aria-label={`${DOCK_LABEL[key]} 범례 펼치기`}
                title={DOCK_LABEL[key]}
                onClick={() => {
                  onTab(key);
                  onCollapsedChange(false);
                }}
              >
                <Icon aria-hidden="true" />
              </button>
            );
          })}
        </span>
        {mini && (
          <span className={styles.mini} aria-hidden="true">
            {mini.map((color) => (
              <i key={color} style={{ background: color }} />
            ))}
          </span>
        )}
        <button
          type="button"
          className="dn-iconbtn"
          aria-label="범례 펼치기"
          aria-expanded="false"
          onClick={() => onCollapsedChange(false)}
        >
          <ChevronUp aria-hidden="true" />
        </button>
      </div>
    );
  }
  return (
    <section ref={stackMapPanel} className={`${styles.dock} dn-glass-strong`} aria-label="범례">
      <div className={styles.head}>
        <div className="dn-seg is-icons" role="tablist" aria-label="켜진 레이어">
          {tabs.map((key) => {
            const Icon = LAYER_ICON[key];
            return (
              <button
                type="button"
                role="tab"
                key={key}
                id={`dock-tab-${key}`}
                aria-selected={key === active}
                aria-controls="dock-body"
                aria-label={DOCK_LABEL[key]}
                title={DOCK_LABEL[key]}
                onClick={() => onTab(key)}
              >
                <Icon aria-hidden="true" />
                <span>{DOCK_LABEL[key]}</span>
              </button>
            );
          })}
        </div>
        <button
          type="button"
          className="dn-iconbtn"
          aria-label="범례 접기 (레이어는 켜진 채로 둡니다)"
          aria-expanded="true"
          onClick={() => onCollapsedChange(true)}
        >
          <ChevronDown aria-hidden="true" />
        </button>
      </div>
      <div
        id="dock-body"
        className={`${styles.body} dn-scroll`}
        role="tabpanel"
        aria-labelledby={`dock-tab-${active}`}
        ref={bodyRef}
      />
    </section>
  );
}
