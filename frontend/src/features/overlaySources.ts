export const ELEVATION_SOURCE = "elevation-dem";
export const LAND_ZONES_SOURCE = "national-land-zones";
export type Meters = 100 | 500 | 1000;
export const SOURCE_BY_METERS: Record<
  Meters,
  { sourceId: string; sourceLayer: string; minzoom: number; maxzoom: number }
> = {
  1000: { sourceId: "land-price-grid-1000", sourceLayer: "grid_1000", minzoom: 5, maxzoom: 8 },
  500: { sourceId: "land-price-grid-500", sourceLayer: "grid_500", minzoom: 9, maxzoom: 11 },
  100: { sourceId: "land-price-grid-100", sourceLayer: "grid_100", minzoom: 12, maxzoom: 12 },
};
export const LAND_PRICE_SOURCES = new Set(Object.values(SOURCE_BY_METERS).map((s) => s.sourceId));
