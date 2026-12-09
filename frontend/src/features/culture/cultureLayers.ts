import type { Map as LibreMap } from "maplibre-gl";

export const CULTURE_POINTS_ID = "culture-facility-points";

export function hasCultureFacilityAt(map: LibreMap | null, x: number, y: number) {
  return !!map?.getLayer(CULTURE_POINTS_ID) &&
    map.queryRenderedFeatures([x, y], { layers: [CULTURE_POINTS_ID] }).length > 0;
}
