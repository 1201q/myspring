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
    pos: new Float32Array(length * 2),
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
  const { samePosNext, uniquePosCount } = buildPosIndices(points[0], points[1]);
  return {
    manifest,
    open: points[0],
    close: points[1],
    tier,
    loadedMinMonth,
    hasExactTempFlag,
    uniquePosCount,
    samePosNext,
  };
}

function normalizeFloat32Bits(bits: number): number {
  return bits === 0x80000000 ? 0 : bits;
}

function hashFloat32Pair(a: number, b: number): number {
  let h = Math.imul(a ^ 0x9e3779b1, 0x85ebca6b);
  h = Math.imul(h ^ b, 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * Single-pass pure-TypedArray open-addressing hash over `Float32` coordinate bits that builds:
 * 1. `open.posId` / `close.posId` dense unique-coordinate IDs (`0..uniquePosCount-1`) for CPU dedupe
 * 2. `samePosNext` circular linked list across `open` and `close` for O(k) hover/click lookups.
 */
export function buildPosIndices(
  open: Points,
  close: Points,
): { samePosNext: Uint32Array; uniquePosCount: number } {
  const openLen = open.length;
  const total = openLen + close.length;
  const openPosId = new Uint32Array(openLen);
  const closePosId = new Uint32Array(close.length);
  const samePosNext = new Uint32Array(total);
  open.posId = openPosId;
  close.posId = closePosId;
  if (total === 0) return { samePosNext, uniquePosCount: 0 };

  let cap = 16;
  const minCap = Math.ceil(total * 1.5);
  while (cap < minCap) cap <<= 1;
  const mask = cap - 1;
  const buckets = new Int32Array(cap).fill(-1);
  const openBits = new Uint32Array(open.pos.buffer, open.pos.byteOffset, openLen * 2);
  const closeBits = new Uint32Array(close.pos.buffer, close.pos.byteOffset, close.length * 2);
  let uniquePosCount = 0;

  for (let u = 0; u < total; u++) {
    const k0 = normalizeFloat32Bits(u < openLen ? openBits[u * 2] : closeBits[(u - openLen) * 2]);
    const k1 = normalizeFloat32Bits(
      u < openLen ? openBits[u * 2 + 1] : closeBits[(u - openLen) * 2 + 1],
    );
    let slot = hashFloat32Pair(k0, k1) & mask;
    while (true) {
      const head = buckets[slot];
      if (head === -1) {
        const pid = uniquePosCount++;
        buckets[slot] = u;
        samePosNext[u] = u;
        if (u < openLen) openPosId[u] = pid;
        else closePosId[u - openLen] = pid;
        break;
      }
      const h0 = normalizeFloat32Bits(
        head < openLen ? openBits[head * 2] : closeBits[(head - openLen) * 2],
      );
      const h1 = normalizeFloat32Bits(
        head < openLen ? openBits[head * 2 + 1] : closeBits[(head - openLen) * 2 + 1],
      );
      if (h0 === k0 && h1 === k1) {
        samePosNext[u] = samePosNext[head];
        samePosNext[head] = u;
        const pid = head < openLen ? openPosId[head] : closePosId[head - openLen];
        if (u < openLen) openPosId[u] = pid;
        else closePosId[u - openLen] = pid;
        break;
      }
      slot = (slot + 1) & mask;
    }
  }

  return { samePosNext, uniquePosCount };
}

export function assignUniquePosIds(open: Points, close: Points): number {
  return buildPosIndices(open, close).uniquePosCount;
}

export function buildSamePosIndex(open: Points, close: Points): Uint32Array {
  return buildPosIndices(open, close).samePosNext;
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
