import { GeoJsonLayer } from "@deck.gl/layers";
import type { FeatureCollection, Polygon, MultiPolygon } from "geojson";
import type { Map as LibreMap } from "maplibre-gl";
import type { CardPoint } from "../../ui/MapCard";
import type { SgisMetric } from "../sgis/sgisGrid";
import { hasMarketAt } from "../areaLayers.ts";
import { hasRidershipAt } from "../subway/ridershipLayers.ts";
import { hasPointOverlayAt } from "./playbackPicking.ts";

export type PlaceCard =
  | {
      kind: "dong" | "population";
      code: string;
      regionId: string;
      point: CardPoint;
      pinned: boolean;
    }
  | {
      kind: "grid";
      metric: SgisMetric;
      value: number;
      population?: number | null;
      workers?: number | null;
      businesses?: number | null;
      label: string;
      year: number | null;
      point: CardPoint;
      pinned: false;
    };

type Places = FeatureCollection<Polygon | MultiPolygon, { code: string }>;
type Options = {
  map: LibreMap | null;
  regionId: string;
  regionSelectMode: boolean;
  dong: Places | null;
  population: Places | null;
  onSelect: (card: PlaceCard) => void;
};

// Transparent Deck layers handle picking; MapLibre draws the fills below the labels.
export function placeLayers({
  map,
  regionId,
  regionSelectMode,
  dong,
  population,
  onSelect,
}: Options) {
  function layer(kind: "dong" | "population", data: Places | null) {
    if (!data) return null;
    return new GeoJsonLayer<{ code: string }>({
      id: kind === "dong" ? "dong-net-change" : "resident-population",
      data,
      pickable: !regionSelectMode,
      filled: true,
      stroked: false,
      getFillColor: [0, 0, 0, 0],
      onClick: ({ object, x, y }) => {
        if (
          !object ||
          hasPointOverlayAt(map, x, y) ||
          hasMarketAt(map, x, y) ||
          (kind === "population" && map && hasRidershipAt(map, x, y))
        )
          return false;
        onSelect({ kind, code: object.properties.code, regionId, point: { x, y }, pinned: true });
        return true;
      },
    });
  }
  return [layer("population", population), layer("dong", dong)];
}
