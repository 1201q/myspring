import { fetchJson } from "../lib/fetchJson.ts";
import type { MultiPolygon, Polygon } from "geojson";
import { createPolygonLocator } from "../lib/geo.ts";
import { displayCategoryForLeaf } from "./displayCategories.ts";

export type PermitLifecycleTag = "NORMAL" | "TEMPORARY" | "SAME_DAY_CANCEL";

export type Business = {
  id: number;
  categoryId: string;
  categoryName?: string | null;
  subCategoryId?: string | null;
  subCategoryName?: string | null;
  brandReclassified?: boolean;
  lifecycleTag?: PermitLifecycleTag;
  name: string;
  businessType: string | null;
  roadAddress: string | null;
  lotAddress: string | null;
  permittedAt: string | null;
  closedAt: string | null;
  longitude: number | null;
  latitude: number | null;
  coordinateStatus: string;
  sourceUrl: string | null;
};

const CATEGORY_FALLBACK_NAMES: Record<string, string> = {
  general_restaurants: "일반음식점",
  rest_cafes: "휴게음식점",
  bakeries: "제과점영업",
  beauty_salons: "미용업",
  barber_shops: "이용업",
  laundries: "세탁업",
  public_baths: "목욕장업",
  hospitals: "병원",
  clinics: "의원",
  pharmacies: "약국",
  optical_shops: "안경업",
  karaoke_rooms: "노래연습장업",
  fitness_centers: "체력단련장업",
  billiard_halls: "당구장업",
  lodgings: "숙박업",
};

const MAX_TEMPORARY_DAYS = 45;
const MS_PER_DAY = 86_400_000;
const CVS_BRAND_PREFIX =
  /^(?:GS\s*25|지에스\s*25|(?:CU|씨유)(?![A-Za-z0-9])|세븐\s*일레븐|7-?ELEVEN|이마트\s*24|emart\s*24|미니스[톱탑]|MINISTOP|스토리웨이|STORYWAY|씨스페이스|C-?SPACE|바이더웨이|BUY\s*THE\s*WAY|위드미|WITH\s*ME)/i;

function parseIsoDay(value: string | null): number | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const ms = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Classifies lifecycle noise using the server tag when present, with identical client fallback
 * (0-day cancel, 1–45d short closure, or explicit '한시적'/'(한시)' keyword).
 */
export function businessLifecycle(b: Pick<Business, "lifecycleTag" | "name" | "permittedAt" | "closedAt">): PermitLifecycleTag {
  if (
    b.lifecycleTag === "NORMAL" ||
    b.lifecycleTag === "TEMPORARY" ||
    b.lifecycleTag === "SAME_DAY_CANCEL"
  ) {
    return b.lifecycleTag;
  }
  const openMs = parseIsoDay(b.permittedAt);
  const closeMs = parseIsoDay(b.closedAt);
  if (openMs !== null && closeMs !== null && closeMs >= openMs) {
    const days = Math.round((closeMs - openMs) / MS_PER_DAY);
    if (days === 0) return "SAME_DAY_CANCEL";
    if (days <= MAX_TEMPORARY_DAYS) return "TEMPORARY";
  }
  if (b.name && (b.name.includes("한시적") || b.name.includes("(한시)"))) {
    return "TEMPORARY";
  }
  return "NORMAL";
}

export function businessLifecycleLabel(tag: PermitLifecycleTag): string | null {
  if (tag === "TEMPORARY") return "한시·단기";
  if (tag === "SAME_DAY_CANCEL") return "당일 폐업";
  return null;
}

/** Returns display group + raw permit origin (e.g. primary "카페·디저트", origin "휴게음식점 · 다방"). */
export function businessCategoryDisplay(
  b: Pick<
    Business,
    | "categoryId"
    | "categoryName"
    | "subCategoryId"
    | "subCategoryName"
    | "businessType"
    | "name"
    | "brandReclassified"
  >,
): { primary: string; origin: string | null; brandReclassified: boolean } {
  const catName = b.categoryName || CATEGORY_FALLBACK_NAMES[b.categoryId] || null;
  const rawType = b.businessType?.trim() || null;
  const originParts = [catName, rawType && rawType !== catName ? rawType : null].filter(Boolean);
  const origin = originParts.length ? originParts.join(" · ") : null;

  if (b.subCategoryId) {
    const groupName = displayCategoryForLeaf(b.subCategoryId)?.name ?? b.subCategoryName ?? null;
    if (groupName) {
      return {
        primary: groupName,
        origin: origin && origin !== groupName ? origin : null,
        brandReclassified: !!b.brandReclassified,
      };
    }
  }
  if (b.categoryId === "rest_cafes" && b.name && CVS_BRAND_PREFIX.test(b.name.trim())) {
    return {
      primary: "편의점",
      origin: origin && origin !== "편의점" ? origin : null,
      brandReclassified: rawType !== "편의점",
    };
  }
  if (b.subCategoryName) {
    return {
      primary: b.subCategoryName,
      origin: origin && origin !== b.subCategoryName ? origin : null,
      brandReclassified: !!b.brandReclassified,
    };
  }
  const directGroup = displayCategoryForLeaf(b.categoryId);
  if (directGroup && directGroup.name !== catName) {
    return {
      primary: directGroup.name,
      origin: origin && origin !== directGroup.name ? origin : null,
      brandReclassified: false,
    };
  }
  if (rawType) {
    return {
      primary: rawType,
      origin: catName && catName !== rawType ? catName : null,
      brandReclassified: false,
    };
  }
  return { primary: catName || "업종 정보 없음", origin: null, brandReclassified: false };
}

const SIDO_SHORT_NAMES: readonly [RegExp, string][] = [
  [/^서울특별시\s+/, "서울 "],
  [/^부산광역시\s+/, "부산 "],
  [/^대구광역시\s+/, "대구 "],
  [/^인천광역시\s+/, "인천 "],
  [/^광주광역시\s+/, "광주 "],
  [/^대전광역시\s+/, "대전 "],
  [/^울산광역시\s+/, "울산 "],
  [/^세종특별자치시\s+/, "세종 "],
  [/^전남광주통합특별시\s+/, "전남광주 "],
  [/^경기도\s+/, "경기 "],
  [/^강원특별자치도\s+/, "강원 "],
  [/^강원도\s+/, "강원 "],
  [/^충청북도\s+/, "충북 "],
  [/^충청남도\s+/, "충남 "],
  [/^전북특별자치도\s+/, "전북 "],
  [/^전라북도\s+/, "전북 "],
  [/^전라남도\s+/, "전남 "],
  [/^경상북도\s+/, "경북 "],
  [/^경상남도\s+/, "경남 "],
  [/^제주특별자치도\s+/, "제주 "],
];

/** 검색 목록용 축약 주소: 괄호·쉼표 뒤 상세 호수/층수/건물명을 제거하고 시도명을 축약합니다. */
export function shortBusinessAddress(
  roadAddress: string | null | undefined,
  lotAddress: string | null | undefined,
): string {
  const raw = (roadAddress || lotAddress || "").trim();
  if (!raw) return "";
  let cleaned = raw
    .replace(/\s*\([^)]*\)/g, "")
    .split(",")[0]!
    .replace(/\s+/g, " ")
    .trim();
  for (const [pattern, short] of SIDO_SHORT_NAMES) {
    if (pattern.test(cleaned)) {
      cleaned = cleaned.replace(pattern, short);
      break;
    }
  }
  return cleaned;
}

/** 변환이 끝난 유효한 지도 좌표가 있는지 여부 */
export const located = (b: Business) =>
  b.coordinateStatus === "CONVERTED" &&
  b.longitude !== null &&
  b.latitude !== null &&
  Number.isFinite(b.longitude) &&
  Number.isFinite(b.latitude);

export const fetchBusiness = (id: number, signal: AbortSignal) =>
  fetchJson<Business>(`/api/v1/map/businesses/${id}`, { signal, error: "상세 조회 실패" });

export type SiteHistoryMatchScope = "SELF" | "SAME_UNIT" | "SAME_FLOOR" | "SAME_BUILDING";

export type SiteHistorySummary = {
  totalCount: number;
  activeCount: number;
  closedCount: number;
  recent5yClosedCount: number;
  medianDurationDays: number | null;
  avgDurationDays: number | null;
  excludedNoiseCount: number;
};

export type SiteHistoryUnitSummary = {
  unitLabel: string;
  totalCount: number;
  activeCount: number;
  closedCount: number;
  recent5yClosedCount: number;
  medianDurationDays: number | null;
};

export type SiteHistoryPrevious = {
  id: number;
  name: string;
  categoryId: string;
  categoryName: string | null;
  subCategoryId: string | null;
  subCategoryName: string | null;
  businessType: string | null;
  permittedAt: string | null;
  closedAt: string | null;
  durationDays: number | null;
  unitLabel: string | null;
  matchScope: Exclude<SiteHistoryMatchScope, "SELF">;
  possibleTransfer: boolean;
};

export type SiteHistoryTimelineItem = {
  id: number;
  name: string;
  categoryId: string;
  categoryName: string | null;
  subCategoryId: string | null;
  subCategoryName: string | null;
  businessType: string | null;
  permittedAt: string | null;
  closedAt: string | null;
  durationDays: number | null;
  unitLabel: string | null;
  matchScope: SiteHistoryMatchScope;
  current: boolean;
};

export type SiteHistory = {
  targetId: number;
  buildingAddress: string;
  targetUnitLabel: string | null;
  summary: SiteHistorySummary;
  unitSummary: SiteHistoryUnitSummary | null;
  previousBusiness: SiteHistoryPrevious | null;
  timeline: SiteHistoryTimelineItem[];
  totalTimelineCount: number;
};

export const fetchBusinessSiteHistory = (id: number, signal: AbortSignal) =>
  fetchJson<SiteHistory>(`/api/v1/map/businesses/${id}/site-history`, {
    signal,
    timeout: 6000,
    error: "자리 이력 조회 실패",
  });

export type BusinessSearchResult = {
  items: Business[];
  limit: number;
  nextCursor: string | null;
  hasMore: boolean;
  elapsedMs: number;
};

export type SearchBoundary = { id: string; geometry: Polygon | MultiPolygon };

export async function searchBusinesses(params: {
  boundary?: SearchBoundary | null;
  q: string;
  includeClosed: boolean;
  bbox?: [number, number, number, number] | null;
  lng?: number | null;
  lat?: number | null;
  limit?: number;
  cursor?: string | null;
  signal?: AbortSignal;
}) {
  const qs = new URLSearchParams();
  qs.set("q", params.q);
  if (params.includeClosed) qs.set("includeClosed", "true");
  if (params.bbox) qs.set("bbox", params.bbox.map((v) => v.toFixed(5)).join(","));
  if (params.lng != null && params.lat != null) {
    qs.set("lng", params.lng.toFixed(5));
    qs.set("lat", params.lat.toFixed(5));
  }
  const signal = params.signal ?? new AbortController().signal;
  const locate = params.boundary && createPolygonLocator([params.boundary.geometry]);
  let cursor = params.cursor;
  const items: Business[] = [];
  // Consume complete keyset pages so a filtered page never skips a matching row.
  // Bound automatic scans of sparse envelopes. The UI can continue from nextCursor.
  const limit = params.limit ?? 20;
  qs.set("limit", String(limit));
  for (let page = 1; ; page++) {
    signal.throwIfAborted();
    if (cursor) qs.set("cursor", cursor);
    const result = await fetchJson<BusinessSearchResult>(`/api/v1/map/businesses/search?${qs}`, {
      signal,
      timeout: 8000,
      error: "가게 검색에 실패했습니다.",
    });
    if (!locate) return result;
    for (const item of result.items) {
      const { longitude, latitude } = item;
      if (longitude != null && latitude != null && locate(longitude, latitude) === 0)
        items.push(item);
    }
    if (result.hasMore && (!result.nextCursor || result.nextCursor === cursor))
      throw new Error("다음 검색 위치를 확인하지 못했습니다.");
    if (!result.hasMore || items.length >= limit || page >= 4)
      return { ...result, items, limit };
    cursor = result.nextCursor;
  }
}
