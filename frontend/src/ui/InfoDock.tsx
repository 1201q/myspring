import { CircleDollarSign, Landmark, Map as MapIcon, Mountain, ScanLine, School, Store, TrainFront, Users, X } from "lucide-react";
import type { DockKey } from "./layers";
import { DOCK_LABEL } from "./layers";
import styles from "./InfoDock.module.css";
import { stackMapPanel } from "./mapPanelStack";

type Props = {
  tabs: DockKey[];
  active: DockKey;
  onTab: (key: DockKey) => void;
  onClose: () => void;
  /** Receives the body element; each layer's owner portals its content into it. */
  bodyRef: (el: HTMLDivElement | null) => void;
};

/** Same icons as the layer sheet tiles. */
const ICONS: Record<DockKey, typeof MapIcon> = {
  dong: MapIcon,
  population: Users,
  elevation: Mountain,
  landZones: ScanLine,
  landPrice: CircleDollarSign,
  commercialRent: Store,
  subway: TrainFront,
  schools: School,
  culture: Landmark,
};

/**
 * Bottom-right card that exists only while a dock layer is on. One icon tab per such layer; the
 * selected tab also shows its name.
 */
export default function InfoDock({ tabs, active, onTab, onClose, bodyRef }: Props) {
  return (
    <section
      ref={stackMapPanel}
      className={`${styles["dock"]} dn-glass-strong`}
      aria-label="레이어 정보"
    >
      <div className={styles["dock-head"]}>
        <div className={styles["dock-tabs"]} role="tablist" aria-label="켜진 레이어">
          {tabs.map((key) => {
            const Icon = ICONS[key];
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
          className={styles["dock-close"]}
          aria-label="정보 닫기 (레이어는 켜진 채로 둡니다)"
          onClick={onClose}
        >
          <X aria-hidden="true" />
        </button>
      </div>
      <div
        id="dock-body"
        className={`${styles["dock-body"]} dn-scroll${active === "subway" ? ` ${styles["is-split"]}` : ""}`}
        role="tabpanel"
        aria-labelledby={`dock-tab-${active}`}
        ref={bodyRef}
      />
    </section>
  );
}
