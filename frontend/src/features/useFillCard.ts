import { useEffect, useState } from "react";
import type { Map as LibreMap, MapLayerMouseEvent } from "maplibre-gl";
import type { CardPoint } from "../ui/MapCard";
import { isAnyPopupPinned } from "../ui/mapPopupFocus";
import { hasCultureFacilityAt } from "./culture/cultureLayers";
import { hasHospitalAt } from "./hospitals/hospitalLayers";
import { hasTraditionalMarketAt } from "./markets/marketLayers";
import { hasSchoolAt } from "./schools/schoolLayers";
import { hasApartmentAt } from "./apartments/apartmentLayers";
import { hasRidershipAt } from "./subway/ridershipLayers";
import { hasMarketAt } from "./areaLayers";

type Selection = { value: unknown; point: CardPoint; pinned: boolean };

/** The fill is below business points, facilities and station circles. */
export function useFillCard(
  map: LibreMap | null,
  layer: string,
  property: string,
  enabled: boolean,
) {
  const [card, setCard] = useState<Selection | null>(null);
  useEffect(() => {
    if (!map || !enabled) return;
    const close = () => setCard(null);
    const leave = () => setCard((current) => (current?.pinned ? current : null));
    const show = (event: MapLayerMouseEvent) => {
      const { x, y } = event.point;
      const pinned = event.type === "click";
      if (!pinned && isAnyPopupPinned()) {
        leave();
        return;
      }
      const value = event.features?.[0]?.properties[property];
      if (
        value == null ||
        map.isMoving() ||
        hasCultureFacilityAt(map, x, y) ||
        hasHospitalAt(map, x, y) ||
        hasTraditionalMarketAt(map, x, y) ||
        hasSchoolAt(map, x, y) ||
        hasApartmentAt(map, x, y) ||
        hasRidershipAt(map, x, y) ||
        hasMarketAt(map, x, y)
      ) {
        leave();
        return;
      }
      setCard((current) =>
        current?.pinned && !pinned ? current : { value, point: { x, y }, pinned },
      );
    };
    map.on("mousemove", layer, show);
    map.on("mouseleave", layer, leave);
    map.on("click", layer, show);
    map.on("movestart", close);
    return () => {
      map.off("mousemove", layer, show);
      map.off("mouseleave", layer, leave);
      map.off("click", layer, show);
      map.off("movestart", close);
      close();
    };
  }, [map, layer, property, enabled]);
  return { card: enabled ? card : null, close: () => setCard(null) };
}
