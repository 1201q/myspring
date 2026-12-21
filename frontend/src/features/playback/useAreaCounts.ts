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
) {
  const areaCode = areaFeature?.properties.code ?? null;
  const areaMask = useMemo(
    () =>
      areaFeature && dong.boundaries
        ? areaDongMask(
            dong.boundaries.features.map((feature) => feature.properties.code),
            areaFeature.properties,
          )
        : null,
    [areaFeature, dong.boundaries],
  );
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
  const normalMonthlyCounts = useMemo(
    () =>
      data
        ? filterMonthlyCounts(
            [data.open, data.close],
            data.manifest.minMonth,
            data.manifest.maxMonth,
            data.manifest.categories.length,
            true,
          )
        : null,
    [data],
  );
  const areaPending = !!areaCode && !areaCounts;
  // manifest의 monthlyCounts와 같은 배치. 시군구·한시 제외 설정을 반영합니다.
  const monthlyCounts = areaCode
    ? areaCounts
    : ((includeTemporary ? data?.manifest.monthlyCounts : normalMonthlyCounts) ?? null);

  return { areaMask, areaFlags, monthlyCounts, areaPending };
}
