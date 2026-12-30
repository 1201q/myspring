import { useEffect } from "react";
import type { GeoJSONSource, Map as LibreMap } from "maplibre-gl";
import type { MapPalette } from "../../lib/theme";
import {
  REGION_LABEL_LAYER,
  REGION_LABELS,
  regionLabelColor,
  type RegionLabels,
} from "./regionLabels";

type Options = {
  map: LibreMap | null;
  /** 선택 모드가 아니면 null. */
  labels: RegionLabels | null;
  active: (string | null | undefined)[];
  palette: MapPalette;
};

export function useRegionLabels({ map, labels, active, palette }: Options) {
  const enabled = labels !== null;
  useEffect(() => {
    if (!map || !enabled) return;
    // 같은 지명이 두 번 보이지 않도록 선택 모드 동안 배경 지도의 지명을 숨깁니다.
    const places = map
      .getStyle()
      .layers.filter((layer) => layer.type === "symbol" && layer["source-layer"] === "place")
      .map(({ id }) => ({ id, visibility: map.getLayoutProperty(id, "visibility") }));
    for (const { id } of places) map.setLayoutProperty(id, "visibility", "none");
    map.addSource(REGION_LABELS, {
      type: "geojson",
      data: { type: "FeatureCollection", features: [] },
    });
    // 맨 위에 올려야 시설·역 이름보다 먼저 자리를 잡습니다.
    map.addLayer(REGION_LABEL_LAYER);
    return () => {
      if (map.getLayer(REGION_LABELS)) map.removeLayer(REGION_LABELS);
      if (map.getSource(REGION_LABELS)) map.removeSource(REGION_LABELS);
      for (const { id, visibility } of places)
        if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", visibility ?? "visible");
    };
  }, [map, enabled]);

  useEffect(() => {
    if (map && labels) map.getSource<GeoJSONSource>(REGION_LABELS)?.setData(labels);
  }, [map, labels]);

  const activeKey = active.filter(Boolean).join(",");
  useEffect(() => {
    if (!map || !enabled) return;
    map.setPaintProperty(
      REGION_LABELS,
      "text-color",
      regionLabelColor(activeKey.split(","), palette),
    );
    map.setPaintProperty(REGION_LABELS, "text-halo-color", palette.mapLandHex);
  }, [map, enabled, activeKey, palette]);
}
