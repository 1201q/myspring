import type { Map as LibreMap } from "maplibre-gl";

export const RIDERSHIP_SOURCE_ID = "subway-ridership";
export const RIDERSHIP_MIN_ZOOM = 9;
export const stationShifts = [0, -16, 16] as const;
export const metropolitanShifts = [...stationShifts, -32, 32] as const;
export const stationLayerId = (shift: number) => `${RIDERSHIP_SOURCE_ID}-${shift}`;

export function hasRidershipAt(map: LibreMap, x: number, y: number) {
  if (map.getZoom() < RIDERSHIP_MIN_ZOOM || !map.getSource(RIDERSHIP_SOURCE_ID)) return false;
  const layers = metropolitanShifts.map(stationLayerId).filter((id) => map.getLayer(id));
  return layers.length > 0 && map.queryRenderedFeatures([x, y], { layers }).length > 0;
}
