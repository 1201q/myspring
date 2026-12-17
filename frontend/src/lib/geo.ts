import type { FeatureCollection, MultiPolygon, Polygon, Position } from "geojson";

/** Polygon 또는 MultiPolygon의 폴리곤 목록(각각 링 배열). */
export const polygonsOf = (geometry: Polygon | MultiPolygon): Position[][][] =>
  geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;

/** 주어진 링 꼭짓점들의 [west, south, east, north]. */
export function ringBounds(rings: Position[][]): [number, number, number, number] {
  let west = Infinity,
    south = Infinity,
    east = -Infinity,
    north = -Infinity;
  for (const ring of rings)
    for (const [x, y] of ring) {
      west = Math.min(west, x);
      east = Math.max(east, x);
      south = Math.min(south, y);
      north = Math.max(north, y);
    }
  return [west, south, east, north];
}

// 경계를 포함하는 ray casting. 구멍 안쪽은 바깥으로 칩니다.
function ringState(x: number, y: number, ring: Position[]): number {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[j],
      [bx, by] = ring[i];
    const cross = (x - ax) * (by - ay) - (y - ay) * (bx - ax);
    if (
      Math.abs(cross) < 1e-12 &&
      x >= Math.min(ax, bx) &&
      x <= Math.max(ax, bx) &&
      y >= Math.min(ay, by) &&
      y <= Math.max(ay, by)
    )
      return 2;
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside ? 1 : 0;
}

/** Returns the first geometry index that contains the point, or -1 outside all boundaries. */
export function createPolygonLocator(geometries: (Polygon | MultiPolygon)[]) {
  const grid = new Map<string, { index: number; rings: Position[][] }[]>();
  const cell = (v: number) => Math.floor(v * 50);
  geometries.forEach((geometry, index) => {
    for (const rings of polygonsOf(geometry)) {
      const [west, south, east, north] = ringBounds([rings[0]]);
      const entry = { index, rings };
      for (let x = cell(west); x <= cell(east); x++)
        for (let y = cell(south); y <= cell(north); y++) {
          const key = `${x},${y}`;
          const entries = grid.get(key);
          if (entries) entries.push(entry);
          else grid.set(key, [entry]);
        }
    }
  });
  return (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return -1;
    for (const { index, rings } of grid.get(`${cell(x)},${cell(y)}`) ?? []) {
      if (ringState(x, y, rings[0]) && !rings.slice(1).some((r) => ringState(x, y, r) === 1))
        return index;
    }
    return -1;
  };
}

/**
 * `data`가 비어 있지 않은 FeatureCollection이고, 모든 피처가 주어진 geometry 종류 중 하나이며
 * `valid`를 통과하는지 여부.
 */
export function isFeatureCollection<G extends Polygon | MultiPolygon, P>(
  data: FeatureCollection<G, P>,
  geometries: G["type"][],
  valid: (properties: P | null | undefined) => boolean,
) {
  return (
    data?.type === "FeatureCollection" &&
    Array.isArray(data.features) &&
    data.features.length > 0 &&
    data.features.every(
      (f) => (geometries as string[]).includes(f.geometry?.type) && valid(f.properties),
    )
  );
}
