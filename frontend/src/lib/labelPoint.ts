import type { MultiPolygon, Polygon, Position } from "geojson";
import { polygonsOf, ringBounds } from "./geo.ts";

export type LabelPoint = { position: [number, number]; area: number };

/** 링의 면적(부호 없음). */
function ringArea(ring: Position[]) {
  let sum = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++)
    sum += (ring[j][0] - ring[i][0]) * (ring[j][1] + ring[i][1]);
  return Math.abs(sum / 2);
}

/** 가장 가까운 변까지의 거리. 폴리곤 바깥이면 음수. */
function edgeDistance(x: number, y: number, rings: Position[][]) {
  let inside = false,
    nearest = Infinity;
  for (const ring of rings)
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, ay] = ring[j],
        [bx, by] = ring[i];
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
      const dx = bx - ax,
        dy = by - ay;
      const length = dx * dx + dy * dy;
      const t = length ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length)) : 0;
      nearest = Math.min(nearest, (ax + t * dx - x) ** 2 + (ay + t * dy - y) ** 2);
    }
  return (inside ? 1 : -1) * Math.sqrt(nearest);
}

/**
 * 라벨을 놓을 지점: 가장 넓은 폴리곤에서 경계와 가장 먼 안쪽 점(polylabel 방식).
 * 섬이 많거나 굽은 지역에서도 이름이 경계 밖에 찍히지 않습니다.
 */
export function labelPoint(geometry: Polygon | MultiPolygon): LabelPoint {
  // 경도 간격을 위도에 맞춰 줄여 실제 거리 비율로 계산합니다.
  const [, south, , north] = ringBounds(polygonsOf(geometry).map((rings) => rings[0]));
  const scale = Math.cos((((south + north) / 2) * Math.PI) / 180);
  let rings: Position[][] = [],
    area = -1;
  for (const polygon of polygonsOf(geometry)) {
    const scaled = polygon.map((ring) => ring.map(([x, y]) => [x * scale, y]));
    const size = ringArea(scaled[0]);
    if (size > area) [rings, area] = [scaled, size];
  }
  const [west, bottom, east, top] = ringBounds([rings[0]]);
  const size = Math.min(east - west, top - bottom);
  const cell = (x: number, y: number, half: number) => {
    const distance = edgeDistance(x, y, rings);
    return { x, y, half, distance, max: distance + half * Math.SQRT2 };
  };
  let best = cell((west + east) / 2, (bottom + top) / 2, 0);
  if (size > 0) {
    const precision = size / 40;
    const queue: (typeof best)[] = [];
    for (let x = west; x < east; x += size)
      for (let y = bottom; y < top; y += size)
        queue.push(cell(x + size / 2, y + size / 2, size / 2));
    while (queue.length) {
      let next = 0;
      for (let i = 1; i < queue.length; i++) if (queue[i].max > queue[next].max) next = i;
      const [current] = queue.splice(next, 1);
      if (current.distance > best.distance) best = current;
      if (current.max - best.distance <= precision) break;
      const half = current.half / 2;
      for (const dx of [-half, half])
        for (const dy of [-half, half]) queue.push(cell(current.x + dx, current.y + dy, half));
    }
  }
  return { position: [best.x / scale, best.y], area };
}
