import type { Dataset, Points } from "../../data/nationalPlaybackData";
import { locationKey, type LocationLookup } from "../business/locationGroups.ts";

// Keep the open/close indices aligned with the assignment arrays even when one kind is hidden.
export function pointVisibility(
  data: Dataset | null,
  areaFlags: Float32Array[] | null,
  includeTemporary: boolean,
) {
  if (!data) return null;
  if (!areaFlags && includeTemporary) return null;
  return [data.open, data.close].map((points, kind) => {
    const areaF = areaFlags?.[kind];
    const temp = !includeTemporary ? points.temp : undefined;
    const flags = new Float32Array(points.length);
    for (let i = 0; i < points.length; i++) {
      flags[i] = (!areaF || areaF[i]) && !temp?.[i] ? 1 : 0;
    }
    return flags;
  });
}

export function binaryPoints(data: Dataset | null, visibleFlags: Float32Array[] | null) {
  return (
    data &&
    [data.open, data.close].map((points, kind) => {
      // 점별 필터 카테고리: [업종 코드, 표시 가능 여부(시군구 + 한시 제외 반영)].
      const flags = visibleFlags?.[kind];
      const category = new Float32Array(points.length * 2);
      for (let i = 0; i < points.length; i++) {
        category[i * 2] = points.cat[i];
        category[i * 2 + 1] = flags ? flags[i] : 1;
      }
      return {
        length: points.length,
        attributes: {
          getPosition: { value: points.pos, size: 2 },
          getFilterValue: { value: points.month, size: 1 },
          getFilterCategory: { value: category, size: 2 },
        },
      };
    })
  );
}

export function locationAt(locations: LocationLookup, points: Points, index: number) {
  if (typeof locations === "function") return locations(points, index);
  return locations.get(locationKey(points.pos[index * 2], points.pos[index * 2 + 1]));
}
