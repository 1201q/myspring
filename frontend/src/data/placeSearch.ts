import { fetchJson } from "../lib/fetchJson.ts";

export type PlaceSearchKind = "region" | "area" | "dong";

export type BBox = [number, number, number, number];

export type PlaceSearchItem = {
  kind: PlaceSearchKind;
  id: string;
  regionId: string;
  regionName: string;
  regionFullName: string;
  areaCode: string | null;
  dongCode: string | null;
  /** Primary label displayed in the search result row (e.g. "서울", "수원시 장안구", "청운효자동"). */
  name: string;
  /** Short leaf name (e.g. "서울", "장안구", "청운효자동"). */
  shortName: string;
  /** Secondary parent context label (e.g. "서울특별시", "경기도", "경기도 수원시 장안구"). */
  subLabel: string;
  bbox: BBox;
};

type IndexedPlace = PlaceSearchItem & {
  nameCompact: string;
  shortCompact: string;
  regionFullCompact: string;
  fullCompact: string;
  choseongName: string;
  choseongShort: string;
  choseongFull: string;
};

export type PlaceSearchIndex = {
  version: string;
  items: readonly IndexedPlace[];
};

export type RawPlaceSearchIndex = {
  version: string;
  regions: [id: string, name: string, sourceName: string, bbox: BBox][];
  areas: [
    regionId: string,
    code: string,
    name: string,
    label: string,
    kind: "sgg" | "si" | "gu",
    parent: string | null,
    bbox: BBox,
  ][];
  dongs: [
    regionId: string,
    code: string,
    areaCode: string,
    name: string,
    fullName: string,
    bbox: BBox,
  ][];
};

const INDEX_URL = "/data/place-search-index-20261001.json";

const CHOSEONG = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";
const JAMO_RE = /[ㄱ-ㅎ]/;
const SYLLABLE_RE = /[가-힣]/;

export function toChoseong(text: string): string {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0xac00 && code <= 0xd7a3) {
      out += CHOSEONG[Math.floor((code - 0xac00) / 588)];
    } else if (code >= 0x3131 && code <= 0x314e) {
      out += text[i];
    } else if ((code >= 0x30 && code <= 0x39) || (code >= 0x61 && code <= 0x7a)) {
      out += text[i];
    } else if (code >= 0x41 && code <= 0x5a) {
      out += text[i].toLowerCase();
    }
  }
  return out;
}

function isChoseongToken(token: string): boolean {
  return JAMO_RE.test(token) && !SYLLABLE_RE.test(token);
}

function compactText(text: string): string {
  return text.toLowerCase().replace(/\s+/g, "");
}

function buildIndexedPlace(item: PlaceSearchItem, extraText = ""): IndexedPlace {
  const full = `${item.regionName} ${item.regionFullName} ${item.subLabel} ${item.name} ${extraText}`;
  return {
    ...item,
    nameCompact: compactText(item.name),
    shortCompact: compactText(item.shortName),
    regionFullCompact: compactText(item.regionFullName),
    fullCompact: compactText(full),
    choseongName: toChoseong(item.name),
    choseongShort: toChoseong(item.shortName),
    choseongFull: toChoseong(`${item.regionName} ${item.subLabel} ${item.name}`),
  };
}

export function parsePlaceSearchIndex(raw: RawPlaceSearchIndex): PlaceSearchIndex {
  const regionMap = new Map<string, { name: string; fullName: string }>();
  const areaLabelMap = new Map<string, string>();
  const items: IndexedPlace[] = [];

  for (const [id, name, sourceName, bbox] of raw.regions) {
    regionMap.set(id, { name, fullName: sourceName });
    items.push(
      buildIndexedPlace({
        kind: "region",
        id: `region:${id}`,
        regionId: id,
        regionName: name,
        regionFullName: sourceName,
        areaCode: null,
        dongCode: null,
        name,
        shortName: name,
        subLabel: sourceName,
        bbox,
      }),
    );
  }

  for (const [regionId, code, name, label, _kind, _parent, bbox] of raw.areas) {
    const region = regionMap.get(regionId);
    if (!region) continue;
    areaLabelMap.set(`${regionId}:${code}`, label);
    items.push(
      buildIndexedPlace({
        kind: "area",
        id: `area:${regionId}:${code}`,
        regionId,
        regionName: region.name,
        regionFullName: region.fullName,
        areaCode: code,
        dongCode: null,
        name: label,
        shortName: name,
        subLabel: region.fullName,
        bbox,
      }),
    );
  }

  for (const [regionId, code, areaCode, name, fullName, bbox] of raw.dongs) {
    const region = regionMap.get(regionId);
    if (!region) continue;
    const areaLabel = areaLabelMap.get(`${regionId}:${areaCode}`);
    const subLabel = areaLabel
      ? `${region.fullName} ${areaLabel}`
      : fullName.replace(new RegExp(`\\s+${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`), "");
    items.push(
      buildIndexedPlace(
        {
          kind: "dong",
          id: `dong:${regionId}:${code}`,
          regionId,
          regionName: region.name,
          regionFullName: region.fullName,
          areaCode,
          dongCode: code,
          name,
          shortName: name,
          subLabel,
          bbox,
        },
        fullName,
      ),
    );
  }

  return { version: raw.version, items };
}

let cachedIndex: PlaceSearchIndex | null = null;
let inflight: Promise<PlaceSearchIndex> | null = null;

export function getCachedPlaceSearchIndex(): PlaceSearchIndex | null {
  return cachedIndex;
}

export async function loadPlaceSearchIndex(): Promise<PlaceSearchIndex> {
  if (cachedIndex) return cachedIndex;
  if (!inflight) {
    const controller = new AbortController();
    inflight = fetchJson<RawPlaceSearchIndex>(INDEX_URL, {
      signal: controller.signal,
      timeout: 20000,
      error: "전국 지역 검색 인덱스를 불러오지 못했습니다.",
    })
      .then((raw) => {
        if (!raw || !Array.isArray(raw.regions) || !Array.isArray(raw.areas) || !Array.isArray(raw.dongs)) {
          throw new Error("지역 검색 인덱스 형식이 올바르지 않습니다.");
        }
        const parsed = parsePlaceSearchIndex(raw);
        cachedIndex = parsed;
        return parsed;
      })
      .catch((err) => {
        inflight = null;
        throw err;
      });
  }
  return inflight;
}

const KIND_PRIORITY: Record<PlaceSearchKind, number> = {
  region: 0,
  area: 1,
  dong: 2,
};

export const PLACE_KIND_LABEL: Record<PlaceSearchKind, string> = {
  region: "시·도",
  area: "시군구",
  dong: "행정동",
};

function scoreItem(item: IndexedPlace, compactQuery: string, tokens: string[], lastToken: string): number {
  const allChoseong = isChoseongToken(compactQuery);

  if (allChoseong) {
    if (item.choseongShort === compactQuery || item.choseongName === compactQuery) return 0;
    if (item.choseongShort.startsWith(compactQuery) || item.choseongName.startsWith(compactQuery))
      return 1;
    if (item.choseongName.includes(compactQuery)) return 2;
    if (item.choseongFull.includes(compactQuery)) return 3;
    return -1;
  }

  // Every token must match either compact text or choseong (for mixed queries like "수원 ㅈㅈ").
  for (const token of tokens) {
    if (isChoseongToken(token)) {
      if (!item.choseongFull.includes(token)) return -1;
    } else if (!item.fullCompact.includes(token)) {
      return -1;
    }
  }

  if (
    item.shortCompact === compactQuery ||
    item.nameCompact === compactQuery ||
    (item.kind === "region" && item.regionFullCompact === compactQuery)
  ) {
    return 0;
  }
  if (
    item.shortCompact.startsWith(compactQuery) ||
    item.nameCompact.startsWith(compactQuery) ||
    (item.kind === "region" && item.regionFullCompact.startsWith(compactQuery))
  ) {
    return 1;
  }

  if (tokens.length > 1) {
    if (isChoseongToken(lastToken)) {
      if (item.choseongShort === lastToken || item.choseongName === lastToken) return 1;
      if (item.choseongShort.startsWith(lastToken) || item.choseongName.startsWith(lastToken))
        return 2;
    } else {
      if (item.shortCompact === lastToken || item.nameCompact === lastToken) return 1;
      if (item.shortCompact.startsWith(lastToken) || item.nameCompact.startsWith(lastToken))
        return 2;
    }
  }

  if (item.shortCompact.includes(compactQuery) || item.nameCompact.includes(compactQuery)) {
    return 3;
  }

  return 4;
}

export function searchPlaces(
  index: PlaceSearchIndex,
  query: string,
  options?: { currentRegionId?: string; limit?: number },
): PlaceSearchItem[] {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return [];

  const tokens = trimmed.split(/\s+/).filter(Boolean);
  const compactQuery = tokens.join("");
  const lastToken = tokens[tokens.length - 1] ?? compactQuery;
  const currentRegionId = options?.currentRegionId;
  const limit = options?.limit ?? 24;

  const scored: { item: IndexedPlace; score: number }[] = [];
  for (const item of index.items) {
    const score = scoreItem(item, compactQuery, tokens, lastToken);
    if (score >= 0) {
      scored.push({ item, score });
    }
  }

  scored.sort((a, b) => {
    if (a.score !== b.score) return a.score - b.score;
    const kindDiff = KIND_PRIORITY[a.item.kind] - KIND_PRIORITY[b.item.kind];
    if (kindDiff !== 0) return kindDiff;
    if (currentRegionId) {
      const aCur = a.item.regionId === currentRegionId ? 0 : 1;
      const bCur = b.item.regionId === currentRegionId ? 0 : 1;
      if (aCur !== bCur) return aCur - bCur;
    }
    if (a.item.name.length !== b.item.name.length) {
      return a.item.name.length - b.item.name.length;
    }
    return a.item.name.localeCompare(b.item.name, "ko");
  });

  return scored.slice(0, limit).map((s) => s.item);
}
