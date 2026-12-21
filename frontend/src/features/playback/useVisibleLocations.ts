import { useMemo } from "react";
import type { Dataset } from "../../data/nationalPlaybackData";
import type { BizStyle } from "../../ui/layerStyles";
import { groupLocations, type LocationGroup } from "../business/locationGroups";
import { pointVisibility, binaryPoints } from "./playbackPoints";

type Options = {
  data: Dataset | null;
  areaFlags: Float32Array[] | null;
  includeTemporary: boolean;
  biz: BizStyle;
  from: number;
  currentMonth: number;
  codes: number[];
};

export function useVisibleLocations({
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
  const locations = useMemo(
    () =>
      data
        ? groupLocations(
            [data.open, data.close],
            from,
            currentMonth,
            codes,
            visibleFlags,
            visibleKinds,
          )
        : new Map<string, LocationGroup>(),
    [data, from, currentMonth, codes, visibleFlags, visibleKinds],
  );
  const overlappingLocations = useMemo(
    () => [...locations.values()].filter((group) => group.ids.length > 1),
    [locations],
  );

  const binaryData = useMemo(() => binaryPoints(data, visibleFlags), [data, visibleFlags]);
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
