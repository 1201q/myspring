import type { Points } from "../../data/nationalPlaybackData";

export type LocationGroup = { position: [number, number]; ids: number[] };
export type LocationBounds = readonly [west: number, south: number, east: number, north: number];
export type LocationLookup =
  | Map<string, LocationGroup>
  | ((points: Points, index: number) => LocationGroup | undefined);

export const locationKey = (longitude: number, latitude: number) => `${longitude},${latitude}`;

function createAllowedMatcher(codes: number[]): (code: number) => boolean {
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

// Use the exact coordinates rendered by the binary layers; nearby buildings stay separate.
// `inArea[kind][i]` (1/0), when given, keeps only points inside the selected 시군구.
// `bounds` ([west, south, east, north]), when given, skips points outside the visible viewport.
export function groupLocations(
  points: Points[],
  from: number,
  to: number,
  codes: number[],
  inArea?: Float32Array[] | null,
  visibleKinds?: readonly boolean[],
  bounds?: LocationBounds | null,
) {
  const groups = new Map<string, LocationGroup>();
  if (!codes.length) return groups;
  const isAllowed = createAllowedMatcher(codes);
  const hasBounds = Boolean(bounds);
  const west = bounds ? bounds[0] : 0;
  const south = bounds ? bounds[1] : 0;
  const east = bounds ? bounds[2] : 0;
  const north = bounds ? bounds[3] : 0;

  for (const [kind, entries] of points.entries()) {
    if (visibleKinds && !visibleKinds[kind]) continue;
    const area = inArea?.[kind];
    const { length, pos, month, cat, ids } = entries;
    for (let i = 0; i < length; i++) {
      const longitude = pos[i * 2];
      const latitude = pos[i * 2 + 1];
      if (hasBounds && (longitude < west || longitude > east || latitude < south || latitude > north))
        continue;
      if (month[i] < from || month[i] > to) continue;
      if (area && !area[i]) continue;
      if (!isAllowed(cat[i])) continue;
      const key = locationKey(longitude, latitude);
      const existing = groups.get(key);
      if (existing) existing.ids.push(ids[i]);
      else groups.set(key, { position: [longitude, latitude], ids: [ids[i]] });
    }
  }
  for (const group of groups.values()) {
    if (group.ids.length > 1) {
      group.ids = [...new Set(group.ids)].sort((a, b) => a - b);
    }
  }
  return groups;
}

/**
 * Zero-allocation point lookup for hover/click picking.
 * Scans typed `pos` arrays for exact coordinate matches instead of eagerly building a
 * full-region `Map<string, LocationGroup>` on every timeline/cumulative change.
 */
export function findLocationAt(
  points: Points[],
  targetLon: number,
  targetLat: number,
  from: number,
  to: number,
  codes: number[],
  inArea?: Float32Array[] | null,
  visibleKinds?: readonly boolean[],
): LocationGroup | undefined {
  if (!codes.length) return undefined;
  const isAllowed = createAllowedMatcher(codes);
  let matchedIds: number[] | null = null;

  for (let kind = 0; kind < points.length; kind++) {
    if (visibleKinds && !visibleKinds[kind]) continue;
    const entries = points[kind];
    const area = inArea?.[kind];
    const { length, pos, month, cat, ids } = entries;
    for (let i = 0; i < length; i++) {
      if (pos[i * 2] !== targetLon || pos[i * 2 + 1] !== targetLat) continue;
      if (month[i] < from || month[i] > to) continue;
      if (area && !area[i]) continue;
      if (!isAllowed(cat[i])) continue;
      if (!matchedIds) matchedIds = [ids[i]];
      else matchedIds.push(ids[i]);
    }
  }

  if (!matchedIds) return undefined;
  if (matchedIds.length > 1) {
    matchedIds = [...new Set(matchedIds)].sort((a, b) => a - b);
  }
  return { position: [targetLon, targetLat], ids: matchedIds };
}
