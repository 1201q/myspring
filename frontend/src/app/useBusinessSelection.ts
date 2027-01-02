import { useCallback, useState, useRef, useEffect, useLayoutEffect } from "react";
import type * as maplibregl from "maplibre-gl";
import { fetchBusiness, located, type Business } from "../data/business";
import { MAP_PALETTE, type Theme, type MapPalette } from "../lib/theme";
import { holdMobileSlot } from "../ui/mobileSlot";
import { claimPinnedPopup, isAnyPopupPinned } from "../ui/mapPopupFocus";
import type { FeatureCollection, Point } from "geojson";
import type { LocationGroup } from "../features/business/locationGroups";
import { stackMapPanel } from "../ui/mapPanelStack";
/** 선택한 업소 표시 레이어에 테마 색을 칠합니다. */
function applySelectedPaint(map: maplibregl.Map, palette: MapPalette) {
  map.setPaintProperty("selected-business-halo", "circle-color", palette.accentHex);
  map.setPaintProperty("selected-business-halo", "circle-stroke-color", palette.accentHex);
  map.setPaintProperty("selected-business-core", "circle-color", palette.accentHex);
  map.setPaintProperty("selected-business-core", "circle-stroke-color", palette.mapLandHex);
}

export function useBusinessSelection(
  mapInstance: maplibregl.Map | null,
  theme: Theme,
  setMapError: (message: string) => void,
) {
  const pinned = useRef(false);
  const selectionPopup = useRef<HTMLDivElement | null>(null);
  const [listTop, setListTop] = useState<number | null>(null);
  const [isPinned, setIsPinned] = useState(false);
  const hoveredGroup = useRef<LocationGroup | null>(null);
  const [hoverPoint, setHoverPoint] = useState<{ x: number; y: number } | null>(null);
  const detailRequest = useRef<AbortController | null>(null);
  const [selected, setSelected] = useState<Business | null>(null);
  const [selectedPosition, setSelectedPosition] = useState<[number, number] | null>(null);
  const [locationIds, setLocationIds] = useState<number[]>([]);
  const businessPopupOpen = !!selected || locationIds.length > 1;
  // Phones: a pinned business popup takes the slot above the playback bar from the legend.
  const holdsSlot = isPinned && businessPopupOpen;
  useEffect(() => (holdsSlot ? holdMobileSlot() : undefined), [holdsSlot]);
  useLayoutEffect(() => {
    if (businessPopupOpen) return stackMapPanel(selectionPopup.current);
  }, [businessPopupOpen]);
  const clearSelection = useCallback(() => {
    pinned.current = false;
    setIsPinned(false);
    hoveredGroup.current = null;
    setHoverPoint(null);
    setListTop(null);
    detailRequest.current?.abort();
    setSelected(null);
    setLocationIds([]);
    setSelectedPosition(null);
  }, []);

  useEffect(() => {
    if (!mapInstance) return;
    const closePinnedSelection = () => {
      if (pinned.current) clearSelection();
    };
    const closeOnOutsideClick = (event: MouseEvent) => {
      if (selectionPopup.current && event.composedPath().includes(selectionPopup.current)) return;
      closePinnedSelection();
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") closePinnedSelection();
    };
    mapInstance.on("movestart", closePinnedSelection);
    // Close the old popup before the map handles a click on another point.
    document.addEventListener("click", closeOnOutsideClick, true);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      mapInstance.off("movestart", closePinnedSelection);
      document.removeEventListener("click", closeOnOutsideClick, true);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [mapInstance, clearSelection]);

  useEffect(() => () => detailRequest.current?.abort(), []);
  useEffect(() => {
    if (!mapInstance) return;
    const data: FeatureCollection<Point> = {
      type: "FeatureCollection",
      features:
        selected && located(selected)
          ? [
              {
                type: "Feature",
                properties: {},
                geometry: {
                  type: "Point",
                  coordinates: selectedPosition ?? [selected.longitude!, selected.latitude!],
                },
              },
            ]
          : [],
    };
    const source = mapInstance.getSource("selected-business") as
      maplibregl.GeoJSONSource | undefined;
    if (source) source.setData(data);
    else {
      mapInstance.addSource("selected-business", { type: "geojson", data });
      mapInstance.addLayer({
        id: "selected-business-halo",
        type: "circle",
        source: "selected-business",
        paint: { "circle-radius": 13, "circle-opacity": 0.16, "circle-stroke-width": 1.5 },
      });
      mapInstance.addLayer({
        id: "selected-business-core",
        type: "circle",
        source: "selected-business",
        paint: { "circle-radius": 5, "circle-stroke-width": 2 },
      });
    }
  }, [mapInstance, selected, selectedPosition]);

  useEffect(() => {
    if (mapInstance) applySelectedPaint(mapInstance, MAP_PALETTE[theme]);
  }, [mapInstance, theme]);
  const selectId = useCallback(
    async (id: number) => {
      detailRequest.current?.abort();
      const controller = new AbortController();
      detailRequest.current = controller;
      try {
        const business = await fetchBusiness(id, controller.signal);
        if (!controller.signal.aborted) {
          setSelected(business);
          setMapError("");
        }
      } catch {
        if (!controller.signal.aborted)
          setMapError("상세 정보를 불러오지 못했습니다. 점을 다시 선택해 주세요.");
      }
    },
    [setMapError],
  );

  useEffect(() => (isPinned ? claimPinnedPopup(clearSelection) : undefined), [isPinned, clearSelection]);

  const hoverLocation = useCallback(
    (group: LocationGroup | null, x: number, y: number) => {
      if (pinned.current || isAnyPopupPinned()) return;
      if (!group) {
        clearSelection();
        return;
      }
      setHoverPoint({ x, y });
      if (hoveredGroup.current === group) return;
      hoveredGroup.current = group;
      detailRequest.current?.abort();
      setSelected(null);
      setLocationIds(group.ids.length > 1 ? group.ids : []);
      setSelectedPosition(group.position);
      if (group.ids.length === 1) void selectId(group.ids[0]);
    },
    [clearSelection, selectId],
  );
  const pinLocation = useCallback(
    (ids: number[], position?: [number, number], point?: { x: number; y: number }) => {
      pinned.current = true;
      setListTop(null);
      setIsPinned(true);
      hoveredGroup.current = null;
      setHoverPoint(point ?? null);
      setLocationIds(ids);
      setSelectedPosition(position ?? null);
      // Keep the visible record mounted when pinning the same point.
      if (ids.length === 1 && selected?.id === ids[0]) return;
      detailRequest.current?.abort();
      setSelected(null);
      if (ids.length === 1) void selectId(ids[0]);
    },
    [selected, selectId],
  );

  const backToList = () => {
    detailRequest.current?.abort();
    setSelected(null);
  };
  return {
    hoverLocation,
    pinLocation,
    clearSelection,
    pointActive: hoverPoint !== null && !isPinned,
    popup: {
      selectionPopup,
      hoverPoint,
      selected,
      isPinned,
      listTop,
      setListTop,
      locationIds,
      selectId,
      clearSelection,
      backToList,
    },
  };
}
