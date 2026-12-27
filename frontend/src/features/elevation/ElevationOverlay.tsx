import { ELEVATION_SOURCE } from "../overlaySources";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { ExpressionSpecification, Map as LibreMap, MapEventType } from "maplibre-gl";
import type { Theme } from "../../lib/theme";
import { Source, StatHead, When } from "../../ui/StatParts";
import dockStyles from "../../ui/DockContent.module.css";
import parts from "../../ui/StatParts.module.css";


const COLOR_LAYER = "elevation-color";
const SHADE_LAYER = "elevation-shade";
const ATTRIBUTION_URL = "https://mapterhorn.com/attribution/";
const ELEVATION_STOPS: Record<Theme, { meters: number; color: string }[]> = {
  dark: [
    { meters: 0, color: "#235741" },
    { meters: 100, color: "#45703d" },
    { meters: 250, color: "#827a33" },
    { meters: 500, color: "#a66530" },
    { meters: 900, color: "#b0584b" },
    { meters: 1400, color: "#c5a17e" },
  ],
  light: [
    { meters: 0, color: "#2c6e49" },
    { meters: 100, color: "#5d8a4e" },
    { meters: 250, color: "#a39a4f" },
    { meters: 500, color: "#c28246" },
    { meters: 900, color: "#b86548" },
    { meters: 1400, color: "#c5a17e" },
  ],
};
function elevationColors(theme: Theme): ExpressionSpecification {
  return [
    "interpolate",
    ["linear"],
    ["elevation"],
    -1,
    "transparent",
    ...ELEVATION_STOPS[theme].flatMap(({ meters, color }) => [meters, color]),
  ];
}
const LEGEND_BREAKS = ELEVATION_STOPS.dark.map(
  ({ meters }, index) =>
    meters.toLocaleString("ko-KR") + (index === ELEVATION_STOPS.dark.length - 1 ? "+" : ""),
);

type Props = {
  muted: boolean;
  map: LibreMap | null;
  dock: HTMLDivElement | null;
  theme: Theme;
  opacity?: number;
};

export default function ElevationOverlay({
  muted,
  map,
  dock,
  theme,
  opacity: styleOpacity = 0.75,
}: Props) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!map) return;
    const onError = (event: MapEventType["error"]) => {
      if ("sourceId" in event && event.sourceId === ELEVATION_SOURCE) setFailed(true);
    };
    map.on("error", onError);
    map.addSource(ELEVATION_SOURCE, {
      type: "raster-dem",
      tiles: ["https://tiles.mapterhorn.com/{z}/{x}/{y}.webp"],
      encoding: "terrarium",
      tileSize: 512,
      maxzoom: 12,
      attribution: `<a href="${ATTRIBUTION_URL}" target="_blank" rel="noreferrer">© Mapterhorn</a>`,
    });

    // Draw above land cover and below rivers, buildings, roads and labels.
    const before = map.getLayer("waterway") ? "waterway" : undefined;
    map.addLayer(
      {
        id: COLOR_LAYER,
        type: "color-relief",
        source: ELEVATION_SOURCE,
        paint: { "color-relief-color": elevationColors("dark") },
      },
      before,
    );
    map.addLayer(
      {
        id: SHADE_LAYER,
        type: "hillshade",
        source: ELEVATION_SOURCE,
        paint: { "hillshade-exaggeration": 0.32, "hillshade-illumination-anchor": "map" },
      },
      before,
    );

    return () => {
      map.off("error", onError);
      if (map.getLayer(SHADE_LAYER)) map.removeLayer(SHADE_LAYER);
      if (map.getLayer(COLOR_LAYER)) map.removeLayer(COLOR_LAYER);
      if (map.getSource(ELEVATION_SOURCE)) map.removeSource(ELEVATION_SOURCE);
    };
  }, [map]);

  useEffect(() => {
    if (map?.getLayer(COLOR_LAYER)) {
      map.setPaintProperty(COLOR_LAYER, "color-relief-color", elevationColors(theme));
      map.setPaintProperty(
        COLOR_LAYER,
        "color-relief-opacity",
        Math.min(1, muted ? styleOpacity * 0.58 : styleOpacity),
      );
      const baseShade = muted ? 0.16 : theme === "light" ? 0.36 : 0.26;
      map.setPaintProperty(
        SHADE_LAYER,
        "hillshade-exaggeration",
        Math.min(0.55, baseShade * (styleOpacity / 0.75)),
      );
    }
  }, [map, theme, muted, styleOpacity]);

  if (!dock) return null;
  return createPortal(
    <div className={parts.stack}>
      <StatHead
        title="고도"
        when={<When label="" value="GLO-30" />}
        details={
          <>
            <p>약 30m 격자 기준이며 건물과 나무 높이가 포함될 수 있습니다.</p>
            <Source label="Mapterhorn · Copernicus DEM GLO-30" href={ATTRIBUTION_URL} />
          </>
        }
      />
      {failed && (
        <p className={dockStyles["dock-error"]} role="alert">
          일부 고도 자료를 불러오지 못했습니다. 레이어를 껐다가 다시 켜 주세요.
        </p>
      )}
      <div className="dn-ramp-wrap" role="img" aria-label="고도 범례: 0m ~ 1,400+m">
        <div className="dn-ramp is-continuous" />
        <div className="dn-breaks dn-num">
          {LEGEND_BREAKS.map((text, index) => (
            <span
              key={text}
              style={{ left: `${(index / (LEGEND_BREAKS.length - 1)) * 100}%` }}
            >
              {text}
            </span>
          ))}
        </div>
        <div className="dn-legend-foot">
          <span>낮음(녹) → 높음(갈)</span>
          <span>단위 m</span>
        </div>
      </div>
    </div>,
    dock,
  );
}
