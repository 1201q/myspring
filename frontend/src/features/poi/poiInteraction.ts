import type { Feature, Point } from "geojson";
import type { Map as LibreMap, MapLayerMouseEvent } from "maplibre-gl";
import type { Dispatch, SetStateAction } from "react";
import type { CardPoint } from "../../ui/MapCard";
import { isAnyPopupPinned } from "../../ui/mapPopupFocus";
import type { PoiLayer } from "./poiLayers";

export type PoiSelection<T> = { point: CardPoint; items: T[]; pinned: boolean };
export type PoiHit = Pick<NonNullable<MapLayerMouseEvent["features"]>[number], "id" | "properties">;

export function indexPoiCards<T extends object>(
  prefix: string,
  points: Feature<Point, T>[] | null,
) {
  const cardLookup = new Map<string, T[]>();
  const features = (points ?? []).map((feature, index) => {
    const cardKey = prefix + ":" + (feature.id ?? index);
    cardLookup.set(cardKey, [feature.properties]);
    return { ...feature, properties: { ...feature.properties, cardKey } };
  });
  return { visiblePoints: { type: "FeatureCollection" as const, features }, cardLookup };
}

// Universities can have multiple entries at one marker. Culture uses the
// rendered feature properties directly and may have no feature id.
export function collectPoiItems<T>(features: PoiHit[], lookup?: ReadonlyMap<string, T[]>) {
  const seen = new Set<string | number>();
  const items: T[] = [];
  for (const feature of features) {
    const key = lookup ? feature.properties?.cardKey : feature.id;
    if (lookup && (typeof key !== "string" || !key)) continue;
    if (key !== undefined) {
      if (seen.has(key)) continue;
      seen.add(key);
    }
    if (lookup) items.push(...(lookup.get(key) ?? []));
    else items.push(feature.properties as T);
  }
  return items;
}

export function bindPoiEvents<T>(
  map: LibreMap,
  layer: PoiLayer,
  resolve: (features: PoiHit[]) => T[],
  setSelection: Dispatch<SetStateAction<PoiSelection<T> | null>>,
) {
  const close = () => setSelection(null);
  const leave = () => {
    map.getCanvas().style.cursor = "";
    setSelection((current) => (current?.pinned ? current : null));
  };
  const show = (event: MapLayerMouseEvent) => {
    const { x, y } = event.point;
    const pinned = event.type === "click";
    if (!pinned && isAnyPopupPinned()) return;
    const blocked = map.isMoving() || layer.blockedBy.some((hit) => hit(map, x, y));
    const items = blocked ? [] : resolve(event.features ?? []);
    if (!items.length) {
      if (!pinned) leave();
      return;
    }
    map.getCanvas().style.cursor = "pointer";
    setSelection((current) =>
      current?.pinned && !pinned ? current : { point: { x, y }, items, pinned },
    );
  };
  map.on("mousemove", layer.points, show);
  map.on("mouseleave", layer.points, leave);
  map.on("click", layer.points, show);
  map.on("movestart", close);
  return () => {
    map.off("mousemove", layer.points, show);
    map.off("mouseleave", layer.points, leave);
    map.off("click", layer.points, show);
    map.off("movestart", close);
    map.getCanvas().style.cursor = "";
    close();
  };
}
