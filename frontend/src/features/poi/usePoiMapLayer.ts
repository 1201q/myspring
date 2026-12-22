import { useEffect, useEffectEvent, useState } from "react";
import type { FeatureCollection, Point } from "geojson";
import type { GeoJSONSource, Map as LibreMap, FilterSpecification } from "maplibre-gl";
import { MAP_PALETTE, type Theme } from "../../lib/theme";
import { POI_LABEL_OFFSET, POI_SIZE_SCALE, type PoiStyle } from "../../ui/layerStyles";
import { createPoiMarkerImage } from "../../ui/poiCanvas";
import { mountPoiLayer, type PoiLayer } from "./poiLayers";
import { bindPoiEvents, collectPoiItems, type PoiHit, type PoiSelection } from "./poiInteraction";

type Options<T> = {
  map: LibreMap | null;
  layer: PoiLayer;
  data: FeatureCollection<Point> | null;
  cardLookup?: ReadonlyMap<string, T[]>;
  category?: string;
  enabled?: boolean;
  muted: boolean;
  theme: Theme;
  poiStyle: PoiStyle;
};

export function usePoiMapLayer<T>({
  map,
  layer,
  data,
  cardLookup,
  category,
  enabled = true,
  muted,
  theme,
  poiStyle,
}: Options<T>) {
  const [selection, setSelection] = useState<PoiSelection<T> | null>(null);
  const ready = data !== null;
  const resolve = useEffectEvent((features: PoiHit[]) => collectPoiItems<T>(features, cardLookup));
  useEffect(() => {
    if (!map || !ready) return;
    return mountPoiLayer(map, layer);
  }, [map, layer, ready]);

  useEffect(() => {
    if (!map || !ready || !enabled) return;
    return bindPoiEvents(map, layer, (features) => resolve(features), setSelection);
  }, [map, layer, ready, enabled]);

  useEffect(() => {
    if (map && data) map.getSource<GeoJSONSource>(layer.source)?.setData(data);
  }, [map, layer, data]);

  useEffect(() => {
    if (!map || !ready || category === undefined) return;
    const filter: FilterSpecification | null = category
      ? ["==", ["get", "category"], category]
      : null;
    map.setFilter(layer.points, filter);
    map.setFilter(layer.labels, filter);
  }, [map, layer, ready, category]);

  const palette = MAP_PALETTE[theme];
  const fill = palette.mark[poiStyle.color] ?? palette[layer.fallback];
  const { shape, size, showLabel } = poiStyle;
  useEffect(() => {
    if (!map || !ready) return;
    for (const marker of layer.markers) {
      const image = createPoiMarkerImage(shape, fill, palette.mapLandHex, {
        size: marker.size,
        innerDot: marker.innerDot,
        innerCross: marker.innerCross && (shape === "square" || shape === "rounded"),
      });
      if (!image) continue;
      if (map.hasImage(marker.id)) map.updateImage(marker.id, image);
      else map.addImage(marker.id, image, { pixelRatio: 2 });
    }
    map.setPaintProperty(layer.labels, "text-color", palette.inkMutedHex);
    map.setPaintProperty(layer.labels, "text-halo-color", palette.mapLandHex);
  }, [map, ready, layer, shape, fill, palette]);

  useEffect(() => {
    if (!map || !ready) return;
    map.setLayoutProperty(layer.points, "icon-size", layer.iconSize(POI_SIZE_SCALE[size]));
    map.setLayoutProperty(layer.labels, "text-offset", [0, POI_LABEL_OFFSET[size]]);
  }, [map, ready, layer, size]);

  const dim = muted && !selection;
  useEffect(() => {
    if (!map || !ready) return;
    map.setPaintProperty(layer.points, "icon-opacity", layer.opacity(dim));
    map.setPaintProperty(layer.labels, "text-opacity", dim ? 0.55 : 1);
  }, [map, ready, layer, dim]);

  useEffect(() => {
    if (!map || !ready) return;
    map.setLayoutProperty(layer.points, "visibility", enabled ? "visible" : "none");
    map.setLayoutProperty(layer.labels, "visibility", enabled && showLabel ? "visible" : "none");
  }, [map, ready, layer, enabled, showLabel]);

  return { selection, closeSelection: () => setSelection(null), fill };
}
