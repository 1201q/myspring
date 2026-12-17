import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { ExpressionSpecification, Map as LibreMap, MapEventType } from "maplibre-gl";
import type { Theme } from "../../lib/theme";
import { ClassLegend, Note, DataDetails, Source, StatHead } from "../../ui/StatParts";
import dockStyles from "../../ui/DockContent.module.css";
import parts from "../../ui/StatParts.module.css";

export const ELEVATION_SOURCE = "elevation-dem";
const COLOR_LAYER = "elevation-color";
const SHADE_LAYER = "elevation-shade";
const ATTRIBUTION_URL = "https://mapterhorn.com/attribution/";
const ELEVATION_STOPS = [
  { meters: 0, color: "#245a43" },
  { meters: 100, color: "#487436" },
  { meters: 250, color: "#7d7a2d" },
  { meters: 500, color: "#9e6631" },
  { meters: 900, color: "#a56447" },
  { meters: 1400, color: "#c5a17e" },
];
const ELEVATION_COLORS: ExpressionSpecification = [
  "interpolate",
  ["linear"],
  ["elevation"],
  -1,
  "transparent",
  ...ELEVATION_STOPS.flatMap(({ meters, color }) => [meters, color]),
];
const LEGEND_COLORS = ELEVATION_STOPS.slice(0, -1).map(
  ({ color }, index) => `linear-gradient(to right, ${color}, ${ELEVATION_STOPS[index + 1].color})`,
);
const LEGEND_BREAKS = ELEVATION_STOPS.map(
  ({ meters }, index) =>
    meters.toLocaleString("ko-KR") + (index === ELEVATION_STOPS.length - 1 ? "+" : ""),
);
const OPACITY = { dark: 0.84, light: 0.68 };

type Props = {
  muted: boolean;
  map: LibreMap | null;
  dock: HTMLDivElement | null;
  theme: Theme;
};

export default function ElevationOverlay({ muted, map, dock, theme }: Props) {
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
        paint: { "color-relief-color": ELEVATION_COLORS },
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
      map.setPaintProperty(
        COLOR_LAYER,
        "color-relief-opacity",
        OPACITY[theme] * (muted ? 0.58 : 0.85),
      );
      map.setPaintProperty(SHADE_LAYER, "hillshade-exaggeration", muted ? 0.13 : 0.22);
    }
  }, [map, theme, muted]);

  if (!dock) return null;
  return createPortal(
    <div className={parts.stack}>
      <StatHead title="표면고도" />
      {failed && (
        <p className={dockStyles["dock-error"]} role="alert">
          일부 고도 자료를 불러오지 못했어요. 레이어를 껐다가 다시 켜 주세요.
        </p>
      )}
      <ClassLegend
        label="표면고도"
        colors={LEGEND_COLORS}
        breaks={LEGEND_BREAKS}
        unit="m"
        empty="색상 없음"
      />
      <Note>낮은 곳은 녹색, 높은 곳은 갈색입니다.</Note>
      <DataDetails>
        <p>약 30m 격자 기준이며 건물과 나무 높이가 포함될 수 있습니다.</p>
        <Source label="Mapterhorn · Copernicus DEM GLO-30" href={ATTRIBUTION_URL} />
      </DataDetails>
    </div>,
    dock,
  );
}
