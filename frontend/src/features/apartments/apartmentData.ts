import type { FeatureCollection, MultiPolygon, Point, Polygon } from "geojson";
import { fetchJson } from "../../lib/fetchJson.ts";
import { createPolygonLocator } from "../../lib/geo.ts";

export const LATEST_YM = 202612;

export type ApartmentProps = {
  id: string;
  n: string;
  u: number;
  d: number;
  ym: number;
  dt: string;
  a: string;
  f?: number;
};

export type ApartmentCollection = FeatureCollection<Point, ApartmentProps>;

export type AgeBand = { label: string; light: string; dark: string };
export const AGE_BANDS: readonly AgeBand[] = [
  { label: "5년 이내", light: "#10b981", dark: "#34d399" },
  { label: "5–15년", light: "#3b82f6", dark: "#60a5fa" },
  { label: "15–30년", light: "#f59e0b", dark: "#fbbf24" },
  { label: "30년+", light: "#e11d48", dark: "#fb7185" },
];

export const apartmentDatasetCache = new Map<string, ApartmentCollection>();

export function isApartmentCollection(data: unknown): data is ApartmentCollection {
  return (
    typeof data === "object" &&
    data !== null &&
    (data as { type?: unknown }).type === "FeatureCollection" &&
    Array.isArray((data as { features?: unknown }).features)
  );
}

export async function fetchApartmentDataset(
  datasetKey: string,
  signal: AbortSignal,
): Promise<ApartmentCollection> {
  const cached = apartmentDatasetCache.get(datasetKey);
  if (cached) return cached;
  const raw = await fetchJson<unknown>(`/data/apartments/${datasetKey}.geojson`, {
    signal,
    error: "아파트 단지 데이터를 불러오지 못했습니다.",
  });
  if (!isApartmentCollection(raw)) {
    throw new Error("아파트 데이터 형식이 올바르지 않습니다.");
  }
  apartmentDatasetCache.set(datasetKey, raw);
  return raw;
}

export type ApartmentBandStat = {
  label: string;
  light: string;
  dark: string;
  complexes: number;
  units: number;
  share: number;
};

export type TopApartment = {
  id: string;
  name: string;
  units: number;
  dongs: number;
  year: number;
  ym: number;
  dt: string;
  address: string;
  floors?: number;
  lng: number;
  lat: number;
};

export type ApartmentSummary = {
  complexCount: number;
  totalUnits: number;
  avgAgeYears: number | null;
  recent5yComplexes: number;
  recent5yUnits: number;
  bands: ApartmentBandStat[];
  topComplexes: TopApartment[];
};

export function summarizeApartments(
  collection: ApartmentCollection,
  boundary: Polygon | MultiPolygon | null,
  refYm = LATEST_YM,
  topLimit = 8,
): ApartmentSummary {
  const locate = boundary ? createPolygonLocator([boundary]) : null;
  const refYear = Math.floor(refYm / 100);
  const refMonth = refYm % 100;

  let complexCount = 0;
  let totalUnits = 0;
  let weightedAgeMonths = 0;
  let recent5yComplexes = 0;
  let recent5yUnits = 0;
  const bandUnits = [0, 0, 0, 0];
  const bandComplexes = [0, 0, 0, 0];
  const matched: TopApartment[] = [];

  for (const feat of collection.features) {
    const coords = feat.geometry?.coordinates;
    if (!coords || coords.length < 2) continue;
    const [lng, lat] = coords;
    if (locate && locate(lng, lat) < 0) continue;
    const p = feat.properties;
    if (!p || p.u <= 0) continue;

    const ageMonths = Math.max(
      0,
      (refYear - Math.floor(p.ym / 100)) * 12 + (refMonth - (p.ym % 100)),
    );
    const diffYm = refYm - p.ym;
    const bandIdx = diffYm < 500 ? 0 : diffYm < 1500 ? 1 : diffYm < 3000 ? 2 : 3;

    complexCount += 1;
    totalUnits += p.u;
    weightedAgeMonths += ageMonths * p.u;
    bandUnits[bandIdx] += p.u;
    bandComplexes[bandIdx] += 1;
    if (bandIdx === 0) {
      recent5yComplexes += 1;
      recent5yUnits += p.u;
    }

    matched.push({
      id: p.id,
      name: p.n,
      units: p.u,
      dongs: p.d,
      year: Math.floor(p.ym / 100),
      ym: p.ym,
      dt: p.dt,
      address: p.a,
      floors: p.f,
      lng,
      lat,
    });
  }

  matched.sort((a, b) => b.units - a.units || b.year - a.year || a.name.localeCompare(b.name));

  return {
    complexCount,
    totalUnits,
    avgAgeYears: totalUnits > 0 ? Math.round((weightedAgeMonths / totalUnits / 12) * 10) / 10 : null,
    recent5yComplexes,
    recent5yUnits,
    bands: AGE_BANDS.map((band, i) => ({
      label: band.label,
      light: band.light,
      dark: band.dark,
      complexes: bandComplexes[i],
      units: bandUnits[i],
      share: totalUnits > 0 ? (bandUnits[i] / totalUnits) * 100 : 0,
    })),
    topComplexes: matched.slice(0, topLimit),
  };
}
