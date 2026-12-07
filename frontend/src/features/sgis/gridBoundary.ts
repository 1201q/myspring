import type { MultiPolygon, Polygon, Position } from "geojson";

type Edge = [start: Position, end: Position];
const latitudeBand = (latitude: number) => Math.floor(latitude * 100);

function cross(a: Position, b: Position, x: number, y: number) {
  return (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
}

// Clip a boundary segment against the convex cell. A touch alone has no area.
function entersCell([start, end]: Edge, corners: Position[], direction: number) {
  let enter = 0;
  let leave = 1;
  for (let i = 0; i < corners.length - 1; i++) {
    const left = direction * cross(corners[i], corners[i + 1], start[0], start[1]);
    const right = direction * cross(corners[i], corners[i + 1], end[0], end[1]);
    if (left <= 0 && right <= 0) return false;
    if (left < 0) enter = Math.max(enter, left / (left - right));
    if (right < 0) leave = Math.min(leave, left / (left - right));
    if (enter >= leave) return false;
  }
  return true;
}

export function gridBoundary(geometry: Polygon | MultiPolygon) {
  const bands = new Map<number, Edge[]>();
  let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  for (const polygon of polygons) {
    for (const ring of polygon) {
      for (let i = 0; i < ring.length - 1; i++) {
        const a = ring[i];
        const b = ring[i + 1];
        west = Math.min(west, a[0], b[0]);
        south = Math.min(south, a[1], b[1]);
        east = Math.max(east, a[0], b[0]);
        north = Math.max(north, a[1], b[1]);
        const edge: Edge = [a, b];
        for (let band = latitudeBand(Math.min(a[1], b[1])); band <= latitudeBand(Math.max(a[1], b[1])); band++) {
          const edges = bands.get(band);
          if (edges) edges.push(edge);
          else bands.set(band, [edge]);
        }
      }
    }
  }

  return (corners: Position[]) => {
    let left = Infinity, bottom = Infinity, right = -Infinity, top = -Infinity;
    for (const [x, y] of corners) {
      left = Math.min(left, x);
      bottom = Math.min(bottom, y);
      right = Math.max(right, x);
      top = Math.max(top, y);
    }
    if (right <= west || left >= east || top <= south || bottom >= north) return false;

    const x = (corners[0][0] + corners[2][0]) / 2;
    const y = (corners[0][1] + corners[2][1]) / 2;
    let inside = false;
    for (const [[ax, ay], [bx, by]] of bands.get(latitudeBand(y)) ?? []) {
      if ((ay > y) !== (by > y) && x < ax + ((y - ay) * (bx - ax)) / (by - ay)) {
        inside = !inside;
      }
    }
    if (inside) return true;

    const direction = Math.sign(cross(corners[0], corners[1], corners[2][0], corners[2][1]));
    for (let band = latitudeBand(bottom); band <= latitudeBand(top); band++) {
      for (const edge of bands.get(band) ?? []) {
        const [[ax, ay], [bx, by]] = edge;
        if (
          Math.max(ax, bx) > left && Math.min(ax, bx) < right &&
          Math.max(ay, by) > bottom && Math.min(ay, by) < top &&
          entersCell(edge, corners, direction)
        ) return true;
      }
    }
    return false;
  };
}
