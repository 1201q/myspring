import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Map as LibreMap } from "maplibre-gl";
import type { Dataset, Points } from "../../data/nationalPlaybackData";
import type { BizStyle } from "../../ui/layerStyles";
import {
  findLocationAt,
  findLocationByIndex,
  groupLocations,
  type LocationBounds,
  type LocationGroup,
  type LocationLookup,
} from "../business/locationGroups";
import { pointVisibility, binaryPoints, dedupedBinaryPoints } from "./playbackPoints";

const EMPTY_OVERLAPPING: LocationGroup[] = [];

function readPaddedBounds(map: LibreMap): LocationBounds {
  const b = map.getBounds();
  const west = b.getWest();
  const east = b.getEast();
  const south = b.getSouth();
  const north = b.getNorth();
  const padX = (east - west) * 0.15;
  const padY = (north - south) * 0.15;
  return [west - padX, south - padY, east + padX, north + padY];
}

type Options = {
  map: LibreMap | null;
  showLocationCounts: boolean;
  data: Dataset | null;
  areaFlags: Float32Array[] | null;
  includeTemporary: boolean;
  biz: BizStyle;
  from: number;
  currentMonth: number;
  codes: number[];
};

export function useVisibleLocations({
  map,
  showLocationCounts,
  data,
  areaFlags,
  includeTemporary,
  biz,
  from,
  currentMonth,
  codes,
}: Options) {
  const visibleFlags = useMemo(
    () => pointVisibility(data, areaFlags, includeTemporary),
    [data, areaFlags, includeTemporary],
  );
  const { showOpen, showClose } = biz;
  const visibleKinds = useMemo(() => [showOpen, showClose], [showOpen, showClose]);

  // Track padded viewport bounds only when zoom >= 15 (same-location count badges active).
  const [viewportTick, setViewportTick] = useState(0);
  useEffect(() => {
    if (!map || !showLocationCounts) return;
    const sync = () => setViewportTick((v) => v + 1);
    map.on("moveend", sync);
    map.on("zoomend", sync);
    return () => {
      map.off("moveend", sync);
      map.off("zoomend", sync);
    };
  }, [map, showLocationCounts]);
  const viewportBounds = useMemo<LocationBounds | null>(
    () => (map && showLocationCounts ? readPaddedBounds(map) : null),
    // `viewportTick` triggers recomputing map bounds after pan/zoom end.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [map, showLocationCounts, viewportTick],
  );

  // Lazy hover/click lookup with 1-slot coordinate cache so switching to 누적 (1.2M+ points)
  // performs zero eager Map/string allocations on the main thread.
  const cacheRef = useRef<{
    token: unknown;
    lon: number;
    lat: number;
    group: LocationGroup | undefined;
  } | null>(null);

  const lookupToken = useMemo(
    () => ({ data, from, currentMonth, codes, visibleFlags, visibleKinds }),
    [data, from, currentMonth, codes, visibleFlags, visibleKinds],
  );

  const locations = useCallback<Extract<LocationLookup, (...args: never[]) => unknown>>(
    (points: Points, index: number) => {
      if (!data) return undefined;
      const lon = points.pos[index * 2];
      const lat = points.pos[index * 2 + 1];
      const cached = cacheRef.current;
      if (cached && cached.token === lookupToken && cached.lon === lon && cached.lat === lat) {
        return cached.group;
      }
      const unifiedIndex = points === data.open ? index : data.open.length + index;
      const group = data.samePosNext
        ? findLocationByIndex(
            [data.open, data.close],
            data.samePosNext,
            unifiedIndex,
            from,
            currentMonth,
            codes,
            visibleFlags,
            visibleKinds,
          )
        : findLocationAt(
            [data.open, data.close],
            lon,
            lat,
            from,
            currentMonth,
            codes,
            visibleFlags,
            visibleKinds,
          );
      cacheRef.current = { token: lookupToken, lon, lat, group };
      return group;
    },
    [data, from, currentMonth, codes, visibleFlags, visibleKinds, lookupToken],
  );

  const overlappingLocations = useMemo(() => {
    if (!data || !showLocationCounts || !visibleKinds.some(Boolean)) return EMPTY_OVERLAPPING;
    const groups = groupLocations(
      [data.open, data.close],
      from,
      currentMonth,
      codes,
      visibleFlags,
      visibleKinds,
      viewportBounds,
    );
    const out: LocationGroup[] = [];
    for (const group of groups.values()) {
      if (group.ids.length > 1) out.push(group);
    }
    return out;
  }, [data, showLocationCounts, from, currentMonth, codes, visibleFlags, visibleKinds, viewportBounds]);

  const shouldDedupe = Boolean(data?.uniquePosCount && currentMonth - from >= 12);
  const fullBinaryData = useMemo(
    () => (shouldDedupe ? null : binaryPoints(data, visibleFlags)),
    [shouldDedupe, data, visibleFlags],
  );
  const dedupedBinaryData = useMemo(
    () =>
      shouldDedupe
        ? dedupedBinaryPoints(data, visibleFlags, from, currentMonth, codes, visibleKinds)
        : null,
    [shouldDedupe, data, visibleFlags, from, currentMonth, codes, visibleKinds],
  );
  const binaryData = shouldDedupe ? dedupedBinaryData : fullBinaryData;
  return useMemo(
    () => ({
      data,
      from,
      currentMonth,
      codes,
      locations,
      overlappingLocations,
      visibleKinds,
      binaryData,
    }),
    [data, from, currentMonth, codes, locations, overlappingLocations, visibleKinds, binaryData],
  );
}
