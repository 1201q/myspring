import { useCallback, useRef, useState } from "react";
import { dongInArea, type SigunguBoundaries } from "../../data/sigungu.ts";

type Target = { regionId: string; areaCode: string | null };
type Selection = { area: { code: string; regionId: string } | null; reportDongCode: string | null };

export function usePlaybackScope(
  regionId: string,
  areas: SigunguBoundaries | null,
  initial?: { areaCode: string | null; reportDongCode: string | null },
) {
  const [selection, setSelection] = useState<Selection>(() => ({
    area: initial?.areaCode ? { code: initial.areaCode, regionId } : null,
    reportDongCode: initial?.reportDongCode ?? null,
  }));
  const searchCameraTarget = useRef<Target | null>(null);
  const changeArea = useCallback(
    (code: string | null, target?: Target) => {
      searchCameraTarget.current = target ?? null;
      setSelection({
        area: code ? { code, regionId: target?.regionId ?? regionId } : null,
        reportDongCode: null,
      });
    },
    [regionId],
  );
  const changeDong = useCallback(
    (code: string | null, target?: Target) => {
      searchCameraTarget.current = target ?? null;
      // During a cross-region jump only the search index knows the new parent.
      const parent = target
        ? target.areaCode
        : code &&
          areas?.features.find((f) => f.properties.kind !== "si" && dongInArea(code, f.properties))
            ?.properties.code;
      setSelection((previous) => ({
        area: parent
          ? { code: parent, regionId: target?.regionId ?? regionId }
          : target
            ? null
            : previous.area,
        reportDongCode: code,
      }));
    },
    [regionId, areas],
  );
  const consumeSearchFit = useCallback(
    (areaCode: string | null, gps: boolean) => {
      if (gps) searchCameraTarget.current = null;
      const pending = searchCameraTarget.current;
      if (!pending || pending.regionId !== regionId) return false;
      // Wait for the new region's district geometry before consuming the target.
      if (pending.areaCode && !areaCode) return true;
      searchCameraTarget.current = null;
      return !pending.areaCode || pending.areaCode === areaCode;
    },
    [regionId],
  );
  return { ...selection, changeArea, changeDong, consumeSearchFit };
}
