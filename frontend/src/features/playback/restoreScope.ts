import { dongInArea, type SigunguBoundaries } from "../../data/sigungu.ts";
import type { DongBoundaries } from "../dong/dongStatistics";

// Missing boundaries are inconclusive, including while a failed request is retried.
export function restoreScope(
  requestedArea: string | null,
  dongCode: string | null,
  areas: SigunguBoundaries | null,
  dongs: DongBoundaries | null,
) {
  if (!areas) return { areaCode: requestedArea, invalidDong: false };
  const area = areas.features.find((f) => f.properties.code === requestedArea);
  const areaCode = area?.properties.code ?? null;
  if (!dongCode || !dongs) return { areaCode, invalidDong: false };
  if (!dongs.features.some((f) => f.properties.code === dongCode))
    return { areaCode, invalidDong: true };
  const parent = areas.features.find(
    ({ properties }) => properties.kind !== "si" && dongInArea(dongCode, properties),
  );
  return { areaCode: parent?.properties.code ?? areaCode, invalidDong: false };
}
