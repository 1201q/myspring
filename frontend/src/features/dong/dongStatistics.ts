import type { FeatureCollection, Polygon, MultiPolygon } from "geojson";
import type { Points } from "../../data/nationalPlaybackData";
import type { MapPalette } from "../../lib/theme";
import { createPolygonLocator } from "../../lib/geo.ts";

export type DongProperties = {
  code: string;
  name: string;
  fullName: string;
  boundaryVersion: string;
};
export type DongBoundaries = FeatureCollection<Polygon | MultiPolygon, DongProperties>;
export type DongCount = { open: number; close: number };
export type DongResult = { counts: DongCount[]; unassigned: DongCount };
/** One dong for the map card: the last 12 months. */
export type DongDetail = {
  /** Up to 12 available months ending at `to`, oldest first, each [개업, 폐업]. */
  months: [number, number][];
};

export function createDongLocator(boundaries: DongBoundaries) {
  // 자료가 동 코드 순으로 정렬돼 있어, 공유 경계의 주인이 항상 하나로 정해집니다.
  return createPolygonLocator(boundaries.features.map((feature) => feature.geometry));
}
/**
 * 종류(개업, 폐업)별 모든 점의 동 인덱스. 어느 폴리곤에도 없으면 -1.
 * 개업과 폐업 이벤트에 모두 나오는 업소는 한 번만 위치를 찾습니다.
 */
export function assignPoints(boundaries: DongBoundaries, points: Points[]): Int32Array[] {
  const locate = createDongLocator(boundaries),
    owners = new Map<number, number>();
  return points.map((p) => {
    const result = new Int32Array(p.length);
    for (let i = 0; i < p.length; i++) {
      let dong = owners.get(p.ids[i]);
      if (dong === undefined) {
        dong = locate(p.pos[i * 2], p.pos[i * 2 + 1]);
        owners.set(p.ids[i], dong);
      }
      result[i] = dong;
    }
    return result;
  });
}
export function buildDongIndex(
  boundaries: DongBoundaries,
  points: Points[],
  min: number,
  max: number,
  categories: number,
  assignments: Int32Array[] = assignPoints(boundaries, points),
) {
  const months = max - min + 2,
    dongs = boundaries.features.length;
  // 마지막 동 칸에는 알려진 폴리곤 밖의 이벤트를 모읍니다.
  // 전체(all)와 한시·단기 제외(normal) 두 prefix-sum 테이블을 만들어 토글 전환이 1ms 이내로 동작합니다.
  const size = (dongs + 1) * categories * 2 * months;
  const histogramAll = new Uint32Array(size);
  const histogramNormal = new Uint32Array(size);
  points.forEach((p, kind) => {
    const temp = p.temp;
    for (let i = 0; i < p.length; i++) {
      const dong = assignments[kind][i];
      const month = p.month[i] - min,
        cat = p.cat[i];
      if (month < 0 || month >= months - 1 || cat < 0 || cat >= categories) continue;
      const idx = (((dong < 0 ? dongs : dong) * categories + cat) * 2 + kind) * months + month + 1;
      histogramAll[idx]++;
      if (!temp?.[i]) histogramNormal[idx]++;
    }
  });
  for (const histogram of [histogramAll, histogramNormal]) {
    for (let base = 0; base < histogram.length; base += months)
      for (let m = 1; m < months; m++) histogram[base + m] += histogram[base + m - 1];
  }
  const run = (
    from: number,
    to: number,
    codes: number[],
    includeTemporary = true,
  ): DongResult => {
    const histogram = includeTemporary ? histogramAll : histogramNormal;
    const start = Math.max(0, from - min),
      end = Math.min(months - 1, to - min + 1);
    const counts = Array.from({ length: dongs + 1 }, (_, dong) => {
      const count = { open: 0, close: 0 };
      if (end <= start) return count;
      for (const cat of codes) {
        if (!Number.isInteger(cat) || cat < 0 || cat >= categories) continue;
        const base = (dong * categories + cat) * 2 * months;
        count.open += histogram[base + end] - histogram[base + start];
        count.close += histogram[base + months + end] - histogram[base + months + start];
      }
      return count;
    });
    return { counts: counts.slice(0, dongs), unassigned: counts[dongs] };
  };
  const range = (
    histogram: Uint32Array,
    dong: number,
    cat: number,
    kind: number,
    from: number,
    to: number,
  ) => {
    const start = Math.max(0, from - min),
      end = Math.min(months - 1, to - min + 1);
    if (end <= start) return 0;
    const base = ((dong * categories + cat) * 2 + kind) * months;
    return histogram[base + end] - histogram[base + start];
  };
  const detail = (
    dong: number,
    to: number,
    codes: number[],
    includeTemporary = true,
  ): DongDetail => {
    const histogram = includeTemporary ? histogramAll : histogramNormal;
    const valid = codes.filter((cat) => Number.isInteger(cat) && cat >= 0 && cat < categories);
    const series: [number, number][] = [];
    for (let month = Math.max(min, to - 11); month <= to; month++) {
      let open = 0,
        close = 0;
      for (const cat of valid) {
        open += range(histogram, dong, cat, 0, month, month);
        close += range(histogram, dong, cat, 1, month, month);
      }
      series.push([open, close]);
    }
    return { months: series };
  };
  return Object.assign(run, { detail });
}

/** Legend class 0–6 (neg-3 … even … pos-3) of a dong, or -1 when it has no records. */
export function dongClass(count: DongCount, scale: number): number {
  if (count.open + count.close === 0) return -1;
  const delta = count.open - count.close;
  const ratio = Math.min(1, Math.abs(delta) / Math.max(1, scale));
  const step = delta === 0 ? 0 : ratio < 1 / 3 ? 1 : ratio < 2 / 3 ? 2 : 3;
  return 3 + Math.sign(delta) * step;
}
/** "서울특별시 마포구 서교동" → "마포구"; "경기도 수원시 장안구 파장동" → "수원시 장안구". */
export function dongDistrict(fullName: string): string {
  const parts = fullName.split(" ");
  return parts.slice(1, -1).join(" ");
}

/** 7단계 발산 색 띠(palette.dong: neg-3 … even … pos-3), 불투명도 0.72. */
export function dongColor(
  count: DongCount,
  scale: number,
  palette: MapPalette,
): [number, number, number, number] {
  const index = dongClass(count, scale);
  if (index < 0) return palette.dongEmpty;
  return [...palette.dong[index], 184];
}
