import type { Dataset, Manifest, Points } from "./nationalPlaybackData.ts";

export type DecodeRequest = {
  bytes: Uint8Array<ArrayBuffer>;
  manifest: Manifest;
  tier: Dataset["tier"];
  loadedMinMonth: number;
};

export function decodePlayback({ bytes, manifest, tier, loadedMinMonth }: DecodeRequest): Dataset {
  const total = bytes.byteLength;
  const view = new DataView(bytes.buffer, bytes.byteOffset, total),
    counts = [0, 0];
  let hasExactTempFlag = false;
  for (let p = 0; p < total; p += 16) {
    const rawKind = view.getUint8(p + 10);
    if ((rawKind & ~3) !== 0 || view.getUint8(p + 11) >= manifest.categories.length)
      throw new Error("이벤트 파일 내용이 올바르지 않습니다.");
    if ((rawKind & 2) !== 0) hasExactTempFlag = true;
    counts[rawKind & 1]++;
  }
  const make = (length: number): Points => ({
    length,
    pos: new Float64Array(length * 2),
    month: new Float32Array(length),
    cat: new Float32Array(length),
    ids: new Uint32Array(length),
    temp: new Uint8Array(length),
  });
  const points = [make(counts[0]), make(counts[1])],
    offsets = [0, 0];
  for (let p = 0; p < total; p += 16) {
    const rawKind = view.getUint8(p + 10),
      kind = rawKind & 1,
      target = points[kind],
      i = offsets[kind]++;
    target.pos[i * 2] = view.getFloat32(p, true);
    target.pos[i * 2 + 1] = view.getFloat32(p + 4, true);
    target.month[i] = view.getInt16(p + 8, true);
    target.cat[i] = view.getUint8(p + 11);
    target.ids[i] = view.getUint32(p + 12, true);
    target.temp![i] = (rawKind & 2) !== 0 ? 1 : 0;
  }
  // Existing binaries without bit-1 flags derive short-term/same-day events by pairing open & close
  // months on the same permit ID (0–1 month span: ~98.3% recall, ~98.7% precision vs exact <=45 days).
  if (!hasExactTempFlag) {
    deriveShortTermFlags(points[0], points[1]);
  }
  return {
    manifest,
    open: points[0],
    close: points[1],
    tier,
    loadedMinMonth,
    hasExactTempFlag,
    samePosNext: buildSamePosIndex(points[0], points[1]),
  };
}

const hashScratchF64 = new Float64Array(2);
const hashScratchU32 = new Uint32Array(hashScratchF64.buffer);

function hashCoords(lon: number, lat: number): number {
  hashScratchF64[0] = lon === 0 ? 0 : lon;
  hashScratchF64[1] = lat === 0 ? 0 : lat;
  let h = Math.imul(hashScratchU32[0] ^ hashScratchU32[1], 0x9e3779b1);
  h = Math.imul(h ^ hashScratchU32[2] ^ hashScratchU32[3], 0x85ebca6b);
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * Builds a circular linked list (`samePosNext`) connecting every point index across
 * `open` (`0..open.length-1`) and `close` (`open.length..total-1`) that shares the exact
 * same `(lon, lat)`. Uses a pure TypedArray open-addressing table to avoid string/Map GC
 * in the decode worker.
 */
export function buildSamePosIndex(open: Points, close: Points): Uint32Array {
  const openLen = open.length;
  const total = openLen + close.length;
  const samePosNext = new Uint32Array(total);
  if (total === 0) return samePosNext;

  let cap = 16;
  const minCap = Math.ceil(total * 1.5);
  while (cap < minCap) cap <<= 1;
  const mask = cap - 1;
  const buckets = new Int32Array(cap).fill(-1);
  const openPos = open.pos;
  const closePos = close.pos;

  for (let u = 0; u < total; u++) {
    const lon = u < openLen ? openPos[u * 2] : closePos[(u - openLen) * 2];
    const lat = u < openLen ? openPos[u * 2 + 1] : closePos[(u - openLen) * 2 + 1];
    let slot = hashCoords(lon, lat) & mask;
    while (true) {
      const head = buckets[slot];
      if (head === -1) {
        buckets[slot] = u;
        samePosNext[u] = u;
        break;
      }
      const hLon = head < openLen ? openPos[head * 2] : closePos[(head - openLen) * 2];
      const hLat = head < openLen ? openPos[head * 2 + 1] : closePos[(head - openLen) * 2 + 1];
      if (hLon === lon && hLat === lat) {
        samePosNext[u] = samePosNext[head];
        samePosNext[head] = u;
        break;
      }
      slot = (slot + 1) & mask;
    }
  }

  return samePosNext;
}

export function deriveShortTermFlags(open: Points, close: Points) {
  const openTemp = open.temp ?? (open.temp = new Uint8Array(open.length));
  const closeTemp = close.temp ?? (close.temp = new Uint8Array(close.length));
  const openMonthById = new Map<number, number>();
  for (let i = 0; i < open.length; i++) {
    openMonthById.set(open.ids[i], open.month[i]);
  }
  const flaggedIds = new Set<number>();
  for (let i = 0; i < close.length; i++) {
    const id = close.ids[i];
    const openMonth = openMonthById.get(id);
    if (openMonth === undefined) continue;
    const span = close.month[i] - openMonth;
    if (span >= 0 && span <= 1) {
      closeTemp[i] = 1;
      flaggedIds.add(id);
    }
  }
  if (flaggedIds.size > 0) {
    for (let i = 0; i < open.length; i++) {
      if (flaggedIds.has(open.ids[i])) openTemp[i] = 1;
    }
  }
}
