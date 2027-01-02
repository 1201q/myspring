import type { Map as LibreMap } from "maplibre-gl";

export const APARTMENT_POINTS_ID = "national-apartments-circles";

export function hasApartmentAt(map: LibreMap | null, x: number, y: number) {
  return (
    !!map?.getLayer(APARTMENT_POINTS_ID) &&
    map.getLayoutProperty(APARTMENT_POINTS_ID, "visibility") !== "none" &&
    map.queryRenderedFeatures([x, y], { layers: [APARTMENT_POINTS_ID] }).length > 0
  );
}
