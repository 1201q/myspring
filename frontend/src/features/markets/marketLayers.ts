import type { Map as LibreMap } from "maplibre-gl";

export const TRADITIONAL_MARKET_POINTS_ID = "traditional-market-points";

export function hasTraditionalMarketAt(map: LibreMap | null, x: number, y: number) {
  return (
    !!map?.getLayer(TRADITIONAL_MARKET_POINTS_ID) &&
    map.getLayoutProperty(TRADITIONAL_MARKET_POINTS_ID, "visibility") !== "none" &&
    map.queryRenderedFeatures([x, y], { layers: [TRADITIONAL_MARKET_POINTS_ID] }).length > 0
  );
}
