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

export type BinaryLayerData = {
  length: number;
  attributes: {
    getPosition: { value: Float32Array; size: 2 };
    getFilterValue?: { value: Float32Array; size: 1 };
    getFilterCategory?: { value: Float32Array; size: 2 };
  };
  /** True when already filtered and deduplicated by unique `(lon, lat)` on CPU. */
  deduped?: boolean;
  /** Maps rendered index `0..length-1` back to the original index in `Points`. */
  sourceIndices?: Uint32Array;
};

export function binaryPoints(
  data: Dataset | null,
  visibleFlags: Float32Array[] | null,
): BinaryLayerData[] | null {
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

function createCategoryMatcher(codes: number[]): (code: number) => boolean {
  let maxCode = -1;
  let allByte = true;
  for (let i = 0; i < codes.length; i++) {
    const c = codes[i];
    if (!Number.isInteger(c) || c < 0 || c > 255) {
      allByte = false;
      break;
    }
    if (c > maxCode) maxCode = c;
  }
  if (allByte) {
    const mask = new Uint8Array(Math.max(1, maxCode + 1));
    for (let i = 0; i < codes.length; i++) mask[codes[i]] = 1;
    return (code: number) => code >= 0 && code <= maxCode && mask[code] === 1;
  }
  const set = new Set(codes);
  return (code: number) => set.has(code);
}

/**
 * Builds filtered, per-location deduplicated `Float32Array` position buffers for wide/cumulative
 * windows so identical building coordinates are drawn at most once per kind on the GPU.
 */
export function dedupedBinaryPoints(
  data: Dataset | null,
  visibleFlags: Float32Array[] | null,
  from: number,
  currentMonth: number,
  codes: number[],
  visibleKinds?: readonly boolean[],
): BinaryLayerData[] | null {
  if (!data || !data.uniquePosCount) return null;
  const uniquePosCount = data.uniquePosCount;
  const isAllowed = codes.length > 0 ? createCategoryMatcher(codes) : null;
  const seen = new Uint8Array(uniquePosCount);

  return [data.open, data.close].map((points, kind) => {
    const posId = points.posId;
    if (!isAllowed || !posId || (visibleKinds && !visibleKinds[kind]) || points.length === 0) {
      return {
        length: 0,
        attributes: { getPosition: { value: new Float32Array(0), size: 2 } },
        deduped: true,
        sourceIndices: new Uint32Array(0),
      };
    }
    if (kind > 0) seen.fill(0);
    const flags = visibleFlags?.[kind];
    const { length, pos, month, cat } = points;
    const maxOut = Math.min(length, uniquePosCount);
    const outPos = new Float32Array(maxOut * 2);
    const outSource = new Uint32Array(maxOut);
    let outLen = 0;

    for (let i = 0; i < length; i++) {
      if (month[i] < from || month[i] > currentMonth) continue;
      if (flags && !flags[i]) continue;
      if (!isAllowed(cat[i])) continue;
      const pid = posId[i];
      if (seen[pid]) continue;
      seen[pid] = 1;
      outPos[outLen * 2] = pos[i * 2];
      outPos[outLen * 2 + 1] = pos[i * 2 + 1];
      outSource[outLen] = i;
      outLen++;
    }

    return {
      length: outLen,
      attributes: {
        getPosition: { value: outPos.subarray(0, outLen * 2), size: 2 },
      },
      deduped: true,
      sourceIndices: outSource.subarray(0, outLen),
    };
  });
}

export function locationAt(locations: LocationLookup, points: Points, index: number) {
  if (typeof locations === "function") return locations(points, index);
  return locations.get(locationKey(points.pos[index * 2], points.pos[index * 2 + 1]));
}
