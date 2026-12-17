import type { Map as LibreMap } from "maplibre-gl";

export const HOSPITAL_POINTS_ID = "general-hospital-points";

export function hasHospitalAt(map: LibreMap | null, x: number, y: number) {
  return (
    !!map?.getLayer(HOSPITAL_POINTS_ID) &&
    map.getLayoutProperty(HOSPITAL_POINTS_ID, "visibility") !== "none" &&
    map.queryRenderedFeatures([x, y], { layers: [HOSPITAL_POINTS_ID] }).length > 0
  );
}
