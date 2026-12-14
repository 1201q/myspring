import type { Map as LibreMap } from "maplibre-gl";

export const SCHOOL_POINTS_ID = "school-points";

export function hasSchoolAt(map: LibreMap | null, x: number, y: number) {
  return (
    !!map?.getLayer(SCHOOL_POINTS_ID) &&
    map.getLayoutProperty(SCHOOL_POINTS_ID, "visibility") !== "none" &&
    map.queryRenderedFeatures([x, y], { layers: [SCHOOL_POINTS_ID] }).length > 0
  );
}
