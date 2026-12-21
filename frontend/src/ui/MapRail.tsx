import { useEffect, useState } from "react";
import type { Map as LibreMap } from "maplibre-gl";
import { LocateFixed, Minus, Moon, MousePointerClick, Plus, Sun } from "lucide-react";
import type { Theme } from "../lib/theme";
import styles from "./MapRail.module.css";
import { useIsMobile } from "./useIsMobile";

type Props = {
  map: LibreMap | null;
  theme: Theme;
  onToggleTheme: () => void;
  regionBounds: [number, number, number, number] | null;
  layerOpen?: boolean;
  regionSelectMode?: boolean;
  onToggleRegionSelectMode?: () => void;
};

/** Bottom-right map controls (design system v2 c3: MapControls). */
export default function MapRail({
  map,
  theme,
  onToggleTheme,
  regionBounds,
  layerOpen,
  regionSelectMode = false,
  onToggleRegionSelectMode,
}: Props) {
  const [zoom, setZoom] = useState(() => map?.getZoom() ?? 10);
  const [limits, setLimits] = useState({ min: 0, max: 24 });
  useEffect(() => {
    if (!map) return;
    const update = () => setZoom(map.getZoom());
    // Sync with the map once it exists, then follow its zoom events.
    // oxlint-disable-next-line react/set-state-in-effect
    setLimits({ min: map.getMinZoom(), max: map.getMaxZoom() });
    update();
    map.on("zoom", update);
    return () => {
      map.off("zoom", update);
    };
  }, [map]);
  const mobile = useIsMobile();
  const zoomText = `줌 ${zoom.toFixed(1)}`;
  const nextTheme = theme === "dark" ? "라이트 모드로 전환" : "다크 모드로 전환";

  const themeBtn = (
    <button
      type="button"
      className={styles["ctl-btn"]}
      aria-label={nextTheme}
      data-tip={nextTheme}
      onClick={onToggleTheme}
    >
      {/* Icon shows the theme it will switch to: Sun in dark, Moon in light. */}
      {theme === "dark" ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
    </button>
  );

  const locateBtn = (
    <button
      type="button"
      className={styles["ctl-btn"]}
      aria-label="재생 지역 전체 보기"
      data-tip="재생 지역 전체 보기"
      disabled={!map || !regionBounds}
      onClick={() => {
        if (!map || !regionBounds) return;
        const [west, south, east, north] = regionBounds;
        map.fitBounds(
          [
            [west, south],
            [east, north],
          ],
          { padding: 45, duration: 600, maxZoom: 11 },
        );
      }}
    >
      <LocateFixed aria-hidden="true" />
    </button>
  );

  const regionSelectBtn = onToggleRegionSelectMode ? (
    <button
      type="button"
      className={`${styles["ctl-btn"]}${regionSelectMode ? ` ${styles["is-active"]}` : ""}`}
      aria-pressed={regionSelectMode}
      aria-label={regionSelectMode ? "지도 지역 선택 종료" : "지도에서 지역 선택"}
      data-tip={regionSelectMode ? "지역 선택 모드 켜짐 · 누르면 종료" : "지도에서 지역 선택"}
      onClick={onToggleRegionSelectMode}
    >
      <MousePointerClick aria-hidden="true" />
    </button>
  ) : null;

  if (mobile) {
    return (
      <div className={styles["ctl-stack"]}>
        <div
          className={`${styles["ctl-grp"]} dn-surface`}
          role="toolbar"
          aria-orientation="vertical"
          aria-label="지도 조작"
        >
          {regionSelectBtn}
          {themeBtn}
          {locateBtn}
        </div>
      </div>
    );
  }

  return (
    <div className={styles["ctl-stack"]} data-layer-open={layerOpen ? "true" : undefined}>
      {regionSelectBtn && (
        <div
          className={`${styles["ctl-grp"]} dn-surface`}
          role="toolbar"
          aria-orientation="vertical"
          aria-label="지역 선택 모드"
        >
          {regionSelectBtn}
        </div>
      )}
      <div
        className={`${styles["ctl-grp"]} dn-surface`}
        role="toolbar"
        aria-orientation="vertical"
        aria-label="화면 테마"
      >
        {themeBtn}
      </div>
      <div
        className={`${styles["ctl-grp"]} dn-surface`}
        role="toolbar"
        aria-orientation="vertical"
        aria-label="확대·축소 및 범위"
      >
        <button
          type="button"
          className={styles["ctl-btn"]}
          aria-label={`확대 (현재 ${zoomText})`}
          data-tip={`확대 · ${zoomText}`}
          disabled={!map || zoom >= limits.max}
          onClick={() => map?.zoomIn()}
        >
          <Plus aria-hidden="true" />
        </button>
        <button
          type="button"
          className={styles["ctl-btn"]}
          aria-label={`축소 (현재 ${zoomText})`}
          data-tip={`축소 · ${zoomText}`}
          disabled={!map || zoom <= limits.min}
          onClick={() => map?.zoomOut()}
        >
          <Minus aria-hidden="true" />
        </button>
        {locateBtn}
      </div>
    </div>
  );
}
