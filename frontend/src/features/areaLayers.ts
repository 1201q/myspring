import type { LayerSpecification, Map as LibreMap } from "maplibre-gl";

export const COMMERCIAL_RENT_FILL = "national-commercial-rent-fill";

/** Insert backgrounds below markets, and markets below transit and labels, in either load order. */
export function areaFillAnchor(layers: readonly LayerSpecification[]) {
  return layers.find(
    (layer) =>
      layer.id === COMMERCIAL_RENT_FILL ||
      layer.id.startsWith("subway-") ||
      layer.type === "symbol",
  )?.id;
}

export function hasMarketAt(map: LibreMap | null, x: number, y: number) {
  return (
    !!map?.getLayer(COMMERCIAL_RENT_FILL) &&
    map.queryRenderedFeatures([x, y], { layers: [COMMERCIAL_RENT_FILL] }).length > 0
  );
}
