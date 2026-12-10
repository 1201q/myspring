import { useEffect, useLayoutEffect, useRef } from "react";
import { CircleDollarSign, Landmark, ListOrdered, Map as MapIcon, Mountain, ScanLine, School, Store, TrainFront, Users } from "lucide-react";
import type { LayerKey, LayerState } from "./layers";
import styles from "./LayerSheet.module.css";
import { useDismiss } from "../lib/useDismiss";
import { stackMapPanel } from "./mapPanelStack";

type Tile = { key: LayerKey; label: string; note: string; Icon: typeof MapIcon };
/** Grouped by how a layer draws: fill (one at a time), overlay (stack), panel (no map drawing). */
const SECTIONS: { title: string; rule: string; radio: boolean; tiles: Tile[] }[] = [
  {
    title: "지도 칠하기",
    rule: "하나만",
    radio: true,
    tiles: [
      { key: "dong", label: "동별 증감", note: "개업 − 폐업", Icon: MapIcon },
      { key: "population", label: "인구", note: "행정동 · 격자", Icon: Users },
      { key: "elevation", label: "고도", note: "표면고도 · 지형 음영", Icon: Mountain },
      { key: "landZones", label: "용도지역", note: "도시계획 지정 · 전국", Icon: ScanLine },
      { key: "landPrice", label: "공시지가", note: "격자별 중앙값", Icon: CircleDollarSign },
      { key: "commercialRent", label: "상가 임대료·공실률", note: "전국 조사 상권 · 분기별", Icon: Store },
    ],
  },
  {
    title: "위에 겹치기",
    rule: "여러 개",
    radio: false,
    tiles: [
      { key: "subway", label: "지하철 노선", note: "현재 노선", Icon: TrainFront },
      { key: "schools", label: "학교 위치", note: "초·중·고 · 대학", Icon: School },
      ...(import.meta.env.DEV
        ? [{ key: "culture" as const, label: "문화시설", note: "도서관 · 박물관 · 미술관 등", Icon: Landmark }]
        : []),
    ],
  },
  {
    title: "패널",
    rule: "",
    radio: false,
    tiles: [{ key: "rank", label: "개업 순위", note: "왼쪽 패널", Icon: ListOrdered }],
  },
];

type Props = {
  layers: LayerState;
  onToggle: (key: LayerKey) => void;
  onClose: () => void;
};

/** 레일의 레이어 버튼 옆 시트: 지도 레이어마다 타일 하나. */
export default function LayerSheet({
  layers, onToggle, onClose,
}: Props) {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => stackMapPanel(root.current), []);
  useDismiss(root, onClose, { ignore: "[data-layer-trigger]" });
  useEffect(() => {
    root.current?.querySelector<HTMLElement>(`.${styles["ls-tile"]}`)?.focus();
  }, []);
  return (
    <div
      id="layer-sheet"
      className={`${styles["ls"]} dn-glass-strong`}
      role="dialog"
      aria-label="지도 레이어"
      ref={root}
    >
      <div className={styles["ls-head"]}>
        <h2>지도 레이어</h2>
        <small>켜면 정보가 함께 나옵니다</small>
      </div>
      {SECTIONS.map((section) => (
        <section key={section.title} className={styles["ls-sec"]}>
          <div className={styles["ls-sec-head"]}>
            <h3>{section.title}</h3>
            {section.rule && <small>{section.rule}</small>}
          </div>
          <div
            className={styles["ls-tiles"]}
            role={section.radio ? "radiogroup" : undefined}
            aria-label={section.radio ? section.title : undefined}
          >
            {section.tiles.map(({ key, label, note, Icon }) => (
              <button
                type="button"
                key={key}
                className={styles["ls-tile"]}
                // Fill layers behave as radios that can also be switched off by pressing again.
                role={section.radio ? "radio" : undefined}
                aria-checked={section.radio ? layers[key] : undefined}
                aria-pressed={section.radio ? undefined : layers[key]}
                onClick={() => onToggle(key)}
              >
                <Icon aria-hidden="true" />
                <span>
                  {label}
                  <small>{note}</small>
                </span>
              </button>
            ))}
          </div>
        </section>
      ))}
      <p className={styles["ls-foot"]}>
        점은 개업, 고리는 폐업입니다. 지도 칠하기에서 다른 것을 고르면 앞의 것은 꺼집니다.
      </p>
    </div>
  );
}
