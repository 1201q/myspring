import { dataUrl } from "../lib/dataUrl.ts";
import { fetchJson } from "../lib/fetchJson.ts";

export type Region = { id: string; name: string; bbox: [number, number, number, number] };
export type Manifest = {
  version: string;
  binaryUrl: string;
  count: number;
  minMonth: number;
  maxMonth: number;
  sourceAsOf?: string | null;
  completeThroughMonth?: number | null;
  recentBinaryUrl?: string | null;
  recentCount?: number | null;
  recentMinMonth?: number | null;
  recordBytes: number;
  monthBase: number;
  regionId: string;
  region: string;
  categories: { code: number; id: string; name: string; parentId?: string }[];
  monthlyCounts: number[];
  opens: number;
  closes: number;
};

export function lastAvailableMonth(manifest: Manifest): number {
  const lastComplete = manifest.completeThroughMonth ?? manifest.maxMonth - 1;
  return Math.max(manifest.minMonth, Math.min(manifest.maxMonth, lastComplete));
}

export function resolveRecentMeta(manifest: Manifest): {
  recentMinMonth: number;
  recentCount: number;
} {
  const lastComplete = manifest.completeThroughMonth ?? manifest.maxMonth;
  const recentMinMonth =
    manifest.recentMinMonth ?? Math.max(manifest.minMonth, lastComplete - 11);
  if (typeof manifest.recentCount === "number" && Number.isSafeInteger(manifest.recentCount)) {
    return { recentMinMonth, recentCount: manifest.recentCount };
  }
  const cats = manifest.categories.length;
  let recentCount = 0;
  for (let m = recentMinMonth; m <= manifest.maxMonth; m++) {
    const offset = (m - manifest.minMonth) * 2 * cats;
    for (let i = 0; i < 2 * cats; i++) {
      recentCount += manifest.monthlyCounts[offset + i] ?? 0;
    }
  }
  return { recentMinMonth, recentCount };
}

export type Points = {
  length: number;
  pos: Float64Array;
  month: Float32Array;
  cat: Float32Array;
  ids: Uint32Array;
  /** 1 for same-day cancel or temporary/short-term (<=45d / <=1 month span), 0 for normal. */
  temp?: Uint8Array;
};

export type DatasetTier = "recent" | "full";

export type Dataset = {
  manifest: Manifest;
  open: Points;
  close: Points;
  /** "recent" covers recent ~12 months (~350KB); "full" covers all 36 years. */
  tier: DatasetTier;
  /** Earliest month index guaranteed to be present in `open` / `close`. */
  loadedMinMonth: number;
  /** True when events.bin carried exact day-level temporary flags in bit 1 of kind. */
  hasExactTempFlag?: boolean;
};

export type LoadProgress = {
  stage: "preparing" | "downloading" | "decoding";
  bytes: number;
  total: number;
};

const base = "/api/v1/map/playback/national";

function delay(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = window.setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, ms);
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
  });
}

function externalDataOrigin(): string | null {
  const probe = dataUrl("/data/_");
  if (!/^https?:\/\//i.test(probe)) return null;
  try {
    return new URL(probe).origin;
  } catch {
    return null;
  }
}

function isAllowedBinaryUrl(rawUrl: string, regionId: string): URL | null {
  try {
    const url = new URL(rawUrl, window.location.origin);
    if (
      url.origin === window.location.origin &&
      url.pathname.startsWith(`${base}/${regionId}/`)
    ) {
      return url;
    }
    const cdnOrigin = externalDataOrigin();
    if (
      cdnOrigin &&
      url.origin === cdnOrigin &&
      url.pathname.startsWith(`/data/playback/national/${regionId}/`)
    ) {
      return url;
    }
    return null;
  } catch {
    return null;
  }
}

function candidateBinaryUrls(manifest: Manifest, tier: DatasetTier): URL[] {
  const regionId = manifest.regionId;
  const version = manifest.version;
  const seen = new Set<string>();
  const urls: URL[] = [];
  const pushIfAllowed = (raw: string | null | undefined) => {
    if (!raw) return;
    const parsed = isAllowedBinaryUrl(raw, regionId);
    if (parsed && !seen.has(parsed.href)) {
      seen.add(parsed.href);
      urls.push(parsed);
    }
  };

  const r2Full = dataUrl(`/data/playback/national/${regionId}/events-${version}.bin`);
  const r2Recent = dataUrl(`/data/playback/national/${regionId}/events-recent-${version}.bin`);
  const hasCdn = /^https?:\/\//i.test(r2Full);

  if (tier === "recent") {
    pushIfAllowed(manifest.recentBinaryUrl);
    if (hasCdn) pushIfAllowed(r2Recent);
  } else {
    if (hasCdn && manifest.binaryUrl.startsWith("/api/")) {
      // Prefer R2 Edge CDN first, falling back seamlessly to origin API if version is not yet synced.
      pushIfAllowed(r2Full);
    }
    pushIfAllowed(manifest.binaryUrl);
    if (hasCdn) pushIfAllowed(r2Full);
  }
  return urls;
}

export async function loadRegions(signal: AbortSignal): Promise<Region[]> {
  const { regions } = await fetchJson<{ regions: Region[] }>(`${base}/regions`, {
    signal,
    timeout: 15000,
    error: "재생 지역 목록을 불러오지 못했습니다.",
  });
  if (
    !Array.isArray(regions) ||
    !regions.length ||
    regions.some(
      (r) =>
        !/^[a-z]+$/.test(r.id) ||
        !r.name ||
        r.bbox?.length !== 4 ||
        r.bbox.some((v) => !Number.isFinite(v)),
    )
  )
    throw new Error("지역 정보 형식이 올바르지 않습니다.");
  return regions;
}

async function fetchManifest(
  regionId: string,
  signal: AbortSignal,
  progress: (value: LoadProgress) => void,
): Promise<Manifest> {
  const deadline = Date.now() + 600000;
  let manifest: Manifest;
  progress({ stage: "preparing", bytes: 0, total: 0 });
  while (true) {
    const response = await fetch(`${base}/${encodeURIComponent(regionId)}/manifest.json`, {
      cache: "no-store",
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    });
    if (response.status === 503) {
      if (Date.now() >= deadline)
        throw new Error("첫 데이터 준비가 오래 걸립니다. 잠시 후 다시 조회해 주세요.");
      const retry = Number(response.headers.get("retry-after"));
      await delay(
        Math.min(10000, Math.max(1000, Number.isFinite(retry) && retry > 0 ? retry * 1000 : 2000)),
        signal,
      );
      continue;
    }
    if (!response.ok) throw new Error("지역 재생 정보를 불러오지 못했습니다.");
    manifest = await response.json();
    break;
  }
  if (
    manifest.regionId !== regionId ||
    manifest.recordBytes !== 16 ||
    manifest.monthBase !== 1990 ||
    !Number.isSafeInteger(manifest.count) ||
    manifest.count < 0 ||
    manifest.count > 20000000 ||
    !Number.isInteger(manifest.minMonth) ||
    !Number.isInteger(manifest.maxMonth) ||
    manifest.minMonth < 0 ||
    manifest.maxMonth < manifest.minMonth ||
    !manifest.categories.length ||
    manifest.categories.some((c, i) => c.code !== i) ||
    manifest.monthlyCounts.length !==
      (manifest.maxMonth - manifest.minMonth + 1) * 2 * manifest.categories.length
  )
    throw new Error("지원하지 않는 재생 데이터 형식입니다.");
  return manifest;
}

class IncompleteDownloadError extends Error {}

async function downloadAndDecodeBinary(
  manifest: Manifest,
  url: URL,
  expectedCount: number,
  tier: DatasetTier,
  loadedMinMonth: number,
  signal: AbortSignal,
  progress: (value: LoadProgress) => void,
): Promise<Dataset> {
  const total = expectedCount * 16;
  progress({ stage: "downloading", bytes: 0, total });
  const response = await fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(180000)]),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const bytes = new Uint8Array(total);
  let offset = 0,
    reported = 0;
  if (response.body) {
    const reader = response.body.getReader();
    try {
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        if (offset + chunk.value.length > total)
          throw new Error("이벤트 파일 크기가 일치하지 않습니다.");
        bytes.set(chunk.value, offset);
        offset += chunk.value.length;
        if (offset - reported >= 1048576 || offset === total) {
          progress({ stage: "downloading", bytes: offset, total });
          reported = offset;
        }
      }
    } finally {
      await reader.cancel();
      reader.releaseLock();
    }
  } else {
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength !== total) throw new Error("이벤트 파일 크기가 일치하지 않습니다.");
    bytes.set(new Uint8Array(buffer));
    offset = buffer.byteLength;
  }
  if (offset !== total)
    throw new IncompleteDownloadError("이벤트 파일이 일부만 도착했습니다. 다시 조회해 주세요.");
  signal.throwIfAborted();
  progress({ stage: "decoding", bytes: total, total });
  const view = new DataView(bytes.buffer),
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
  };
}

export async function upgradeRegionDataset(
  manifest: Manifest,
  signal: AbortSignal,
  progress: (value: LoadProgress) => void,
): Promise<Dataset> {
  const candidates = candidateBinaryUrls(manifest, "full");
  if (!candidates.length) throw new Error("이벤트 파일 주소가 올바르지 않습니다.");
  let lastError: unknown;
  for (const url of candidates) {
    signal.throwIfAborted();
    try {
      return await downloadAndDecodeBinary(
        manifest,
        url,
        manifest.count,
        "full",
        manifest.minMonth,
        signal,
        progress,
      );
    } catch (error) {
      if (signal.aborted) throw error;
      lastError = error;
    }
  }
  if (lastError instanceof IncompleteDownloadError) throw lastError;
  throw new Error("지역 이벤트 파일을 불러오지 못했습니다.", { cause: lastError });
}

export async function loadRegionDataset(
  regionId: string,
  signal: AbortSignal,
  progress: (value: LoadProgress) => void,
  options?: { preferRecent?: boolean },
): Promise<Dataset> {
  const manifest = await fetchManifest(regionId, signal, progress);
  const preferRecent = options?.preferRecent ?? true;

  if (preferRecent) {
    const recentCandidates = candidateBinaryUrls(manifest, "recent");
    const { recentMinMonth, recentCount } = resolveRecentMeta(manifest);
    if (recentCandidates.length > 0 && recentCount <= manifest.count) {
      for (const url of recentCandidates) {
        signal.throwIfAborted();
        try {
          return await downloadAndDecodeBinary(
            manifest,
            url,
            recentCount,
            "recent",
            recentMinMonth,
            signal,
            progress,
          );
        } catch (error) {
          if (signal.aborted) throw error;
        }
      }
    }
  }

  return upgradeRegionDataset(manifest, signal, progress);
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

/** Rebuilds monthlyCounts excluding events flagged as temporary/short-term. */
export function filterMonthlyCounts(
  points: Points[],
  min: number,
  max: number,
  categories: number,
  excludeTemporary: boolean,
): number[] {
  const months = max - min + 1;
  const counts = new Array<number>(months * 2 * categories).fill(0);
  points.forEach((p, kind) => {
    const temp = excludeTemporary ? p.temp : undefined;
    for (let i = 0; i < p.length; i++) {
      if (temp?.[i]) continue;
      const t = p.month[i] - min;
      const cat = p.cat[i];
      if (t < 0 || t >= months || cat < 0 || cat >= categories) continue;
      counts[(t * 2 + kind) * categories + cat]++;
    }
  });
  return counts;
}
