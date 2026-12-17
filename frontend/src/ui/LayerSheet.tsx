import { useEffect, useLayoutEffect, useRef } from "react";
import { X } from "lucide-react";
import type { LayerKey, LayerState } from "./layers";
import { FILL_KEYS, LAYER_ICON, LAYER_LABEL } from "./layers";
import styles from "./LayerSheet.module.css";
import { useDismiss } from "../lib/useDismiss";
import { stackMapPanel } from "./mapPanelStack";
import BottomSheet from "./BottomSheet";
import { useIsMobile } from "./useIsMobile";

/** Grouped by how a layer draws: fill (one at a time), overlay (stack), panel (no map drawing). */
const SECTIONS: { title?: string; rule?: string; radio: boolean; keys: LayerKey[] }[] = [
  {
    title: "지도 칠하기",
    rule: "하나만",
    radio: true,
    keys: FILL_KEYS,
  },
  {
    title: "위에 겹치기",
    rule: "여러 개",
    radio: false,
    keys: [
      "commercialRent",
      "subway",
      "schools",
      "hospitals",
      "markets",
      ...(import.meta.env.DEV ? (["culture"] as const) : []),
    ],
  },
  { radio: false, keys: ["rank", "temporary"] },
];

type Props = {
  layers: LayerState;
  onToggle: (key: LayerKey) => void;
  onClose: () => void;
};

function Rows({ layers, onToggle }: Pick<Props, "layers" | "onToggle">) {
  return SECTIONS.map((section, index) => (
    <section key={index} className={styles.sec}>
      {section.title && (
        <p className={`dn-sechead ${styles.sechead}`}>
          {section.title}
          <small>{section.rule}</small>
        </p>
      )}
      <div
        role={section.radio ? "radiogroup" : undefined}
        aria-label={section.radio ? section.title : undefined}
      >
        {section.keys.map((key) => {
          const Icon = LAYER_ICON[key];
          return (
            <button
              type="button"
              key={key}
              className={styles.row}
              // Fill layers behave as radios that can also be switched off by pressing again.
              role={section.radio ? "radio" : undefined}
              aria-checked={section.radio ? layers[key] : undefined}
              aria-pressed={section.radio ? undefined : layers[key]}
              onClick={() => onToggle(key)}
            >
              <Icon aria-hidden="true" />
              <span className={styles.nm}>{LAYER_LABEL[key]}</span>
              <span className={section.radio ? styles.radio : styles.switch} aria-hidden="true" />
            </button>
          );
        })}
      </div>
    </section>
  ));
}

/** 레일의 레이어 버튼 옆 시트: 레이어마다 32px 행 하나. 휴대폰에서는 아래 시트. */
export default function LayerSheet(props: Props) {
  const mobile = useIsMobile();
  if (mobile)
    return (
      <BottomSheet id="layer-sheet" title="지도 레이어" onClose={props.onClose}>
        <div className={styles.touch}>
          <Rows layers={props.layers} onToggle={props.onToggle} />
        </div>
      </BottomSheet>
    );
  return <DesktopSheet {...props} />;
}

function DesktopSheet({ layers, onToggle, onClose }: Props) {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => stackMapPanel(root.current), []);
  useDismiss(root, onClose, { ignore: "[data-layer-trigger]" });
  useEffect(() => {
    root.current?.querySelector<HTMLElement>(`.${styles.row}`)?.focus();
  }, []);
  return (
    <div
      id="layer-sheet"
      className={`${styles.ls} dn-glass-strong`}
      role="dialog"
      aria-label="지도 레이어"
      ref={root}
    >
      <div className={styles.head}>
        <h2>지도 레이어</h2>
        <button type="button" className="dn-iconbtn" aria-label="닫기" onClick={onClose}>
          <X aria-hidden="true" />
        </button>
      </div>
      <Rows layers={layers} onToggle={onToggle} />
    </div>
  );
}
