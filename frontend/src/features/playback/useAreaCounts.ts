import { useMemo } from "react";
import { filterMonthlyCounts, type Dataset } from "../../data/nationalPlaybackData";
import {
  areaDongMask,
  areaPointFlags,
  areaMonthlyCounts,
  type SigunguBoundaries,
} from "../../data/sigungu";
import type { useDongStatistics } from "../dong/useDongStatistics";

export function useAreaCounts(
  data: Dataset | null,
  areaFeature: SigunguBoundaries["features"][number] | null,
  dong: Pick<ReturnType<typeof useDongStatistics>, "boundaries" | "assignments">,
  includeTemporary: boolean,
  dongCode: string | null = null,
) {
  const areaCode = areaFeature?.properties.code ?? null;
  const areaMask = useMemo(() => {
    if (!dong.boundaries) return null;
    if (dongCode) {
      const mask = new Uint8Array(dong.boundaries.features.length);
      for (let i = 0; i < dong.boundaries.features.length; i++) {
        if (dong.boundaries.features[i].properties.code === dongCode) mask[i] = 1;
      }
      return mask;
    }
    if (areaFeature) {
      return areaDongMask(
        dong.boundaries.features.map((feature) => feature.properties.code),
        areaFeature.properties,
      );
    }
    return null;
  }, [dongCode, areaFeature, dong.boundaries]);
  const areaFlags = useMemo(
    () =>
      areaMask && dong.assignments
        ? dong.assignments.map((owners) => areaPointFlags(owners, areaMask))
        : null,
    [areaMask, dong.assignments],
  );
  const areaCounts = useMemo(
    () =>
      data && areaMask && dong.assignments
        ? areaMonthlyCounts(
            [data.open, data.close],
            dong.assignments,
            areaMask,
            data.manifest.minMonth,
            data.manifest.maxMonth,
            data.manifest.categories.length,
            !includeTemporary,
          )
        : null,
    [data, areaMask, dong.assignments, includeTemporary],
  );
  const normalMonthlyCounts = useMemo(() => {
    if (!data) return null;
    const filtered = filterMonthlyCounts(
      [data.open, data.close],
      data.manifest.minMonth,
      data.manifest.maxMonth,
      data.manifest.categories.length,
      true,
    );
    if (data.tier === "recent" && data.loadedMinMonth > data.manifest.minMonth) {
      // Preserve 1990..loadedMinMonth-1 background timeline bars from manifest until full tier loads.
      const stride = 2 * data.manifest.categories.length;
      const splitOffset = (data.loadedMinMonth - data.manifest.minMonth) * stride;
      for (let i = 0; i < splitOffset; i++) {
        filtered[i] = data.manifest.monthlyCounts[i] ?? 0;
      }
    }
    return filtered;
  }, [data]);
  const hasScope = !!dongCode || !!areaCode;
  const areaPending = hasScope && !areaCounts;
  // manifest의 monthlyCounts와 같은 배치. 시군구·행정동·한시 제외 설정을 반영합니다.
  const monthlyCounts = hasScope
    ? areaCounts
    : ((includeTemporary ? data?.manifest.monthlyCounts : normalMonthlyCounts) ?? null);

  return { areaMask, areaFlags, monthlyCounts, areaPending };
}
