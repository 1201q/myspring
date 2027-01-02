import { useEffect, useState } from "react";
import type { FeatureCollection, Point } from "geojson";
import { createPolygonLocator, polygonsOf, ringBounds } from "../../lib/geo";
import { fetchJson } from "../../lib/fetchJson";
import type { DongFeature } from "../../ui/FilterCapsule";

export type NamedPoint = {
  name: string;
  sub?: string;
  color?: string;
  lng: number;
  lat: number;
  props?: Record<string, unknown>;
};

type InfraCache = {
  schools?: NamedPoint[];
  hospitals?: NamedPoint[];
  markets?: NamedPoint[];
  culture?: NamedPoint[];
  metroStations?: NamedPoint[];
  regionalStations?: NamedPoint[];
};

const cache: InfraCache = {};
const dates: Partial<Record<keyof InfraCache, string>> = {};
const statsYears: Partial<Record<keyof InfraCache, number>> = {};
const inflight: Partial<Record<keyof InfraCache, Promise<NamedPoint[]>>> = {};

function loadPoints(key: keyof InfraCache, url: string, subField?: string): Promise<NamedPoint[]> {
  const cached = cache[key];
  if (cached) return Promise.resolve(cached);
  const existing = inflight[key];
  if (existing) return existing;

  const req = fetchJson<FeatureCollection<Point, Record<string, unknown>>>(url, {
    signal: new AbortController().signal,
    timeout: 15000,
    error: "인프라 자료 조회 실패",
  })
    .then((fc) => {
      if (!Array.isArray(fc.features)) throw new Error("시설 자료 형식 오류");
      if ("referenceDate" in fc && typeof fc.referenceDate === "string")
        dates[key] = fc.referenceDate;
      if ("statsYear" in fc && typeof fc.statsYear === "number")
        statsYears[key] = fc.statsYear;
      const list: NamedPoint[] = [];
      for (const f of fc.features ?? []) {
        const coords = f.geometry?.coordinates;
        if (!coords || coords.length < 2) continue;
        const name = String(f.properties?.name ?? "").trim();
        if (!name) continue;
        const sub =
          subField && f.properties?.[subField] ? String(f.properties[subField]) : undefined;
        const color =
          typeof f.properties?.color === "string" && f.properties.color.startsWith("#")
            ? f.properties.color
            : undefined;
        list.push({
          name,
          sub,
          color,
          lng: coords[0],
          lat: coords[1],
          props: f.properties ?? undefined,
        });
      }
      cache[key] = list;
      return list;
    })
    .catch(() => [] as NamedPoint[])
    .finally(() => {
      delete inflight[key];
    });

  inflight[key] = req;
  return req;
}

const FACILITY_URLS: Record<
  "schools" | "hospitals" | "markets" | "culture",
  { url: string; subField: string }
> = {
  schools: { url: "/data/schools.geojson", subField: "level" },
  hospitals: { url: "/data/hospitals.geojson", subField: "grade" },
  markets: { url: "/data/traditional-markets.geojson", subField: "type" },
  culture: { url: "/data/culture-facilities.geojson", subField: "category" },
};

export function getFacilityMeta(kind: keyof typeof FACILITY_URLS) {
  return { date: dates[kind] ?? null, statsYear: statsYears[kind] ?? null };
}

export async function loadFacilityDetail(
  kind: keyof typeof FACILITY_URLS,
  name: string,
  lng: number,
  lat: number,
): Promise<{ item: NamedPoint | null; date: string | null; statsYear: number | null }> {
  const { url, subField } = FACILITY_URLS[kind];
  const rows = await loadPoints(kind, url, subField);
  let best: NamedPoint | null = null;
  let bestDist = Infinity;
  for (const row of rows) {
    if (row.name !== name) continue;
    const dist = Math.hypot(row.lng - lng, row.lat - lat);
    if (dist < bestDist) {
      bestDist = dist;
      best = row;
    }
  }
  return { item: best, date: dates[kind] ?? null, statsYear: statsYears[kind] ?? null };
}

const METRO_REGIONS = new Set(["seoul", "incheon", "gyeonggi", "gangwon", "chungnam"]);

export type DongInfraSummary = {
  points: Record<"schools" | "markets" | "hospitals" | "culture", NamedPoint[] | null>;
  stationPoints: NamedPoint[] | null;
  dates: typeof dates;
  stations: { name: string; lines: string[]; color: string; inDong: boolean }[];
  schools: number;
  schoolNames: string[];
  hospitals: number;
  hospitalNames: string[];
  markets: number;
  marketNames: string[];
  culture: number;
  cultureNames: string[];
};

/**
 * Lazily computes infrastructure facilities inside (and subway stations within ~350m of)
 * a selected administrative dong polygon using already-published static GeoJSON files.
 */
export function useDongInfraSummary(
  feature: DongFeature | null,
  regionId: string,
): { summary: DongInfraSummary | null; loading: boolean } {
  const code = feature?.properties.code ?? null;
  const [state, setState] = useState<{ code: string; summary: DongInfraSummary } | null>(null);

  useEffect(() => {
    if (!feature || !code) return;
    let cancelled = false;

    const useMetro = METRO_REGIONS.has(regionId);
    const stationPromise = useMetro
      ? loadPoints("metroStations", "/data/subway/seoul-metropolitan-stations.geojson", "lineName")
      : loadPoints("regionalStations", "/data/subway/regional-stations.geojson", "lineName");

    Promise.all([
      stationPromise,
      loadPoints("schools", "/data/schools.geojson", "level"),
      loadPoints("hospitals", "/data/hospitals.geojson", "grade"),
      loadPoints("markets", "/data/traditional-markets.geojson", "type"),
      loadPoints("culture", "/data/culture-facilities.geojson", "category"),
    ]).then(([stations, schools, hospitals, markets, culture]) => {
      if (cancelled) return;
      const locate = createPolygonLocator([feature.geometry]);
      const [west, south, east, north] = ringBounds(
        polygonsOf(feature.geometry).map(([shell]) => shell),
      );
      // ~350m buffer around dong bbox for boundary-adjacent subway stations
      const latPad = 0.0032;
      const lngPad = 0.004;

      const stationMap = new Map<string, { lines: Set<string>; color: string; inDong: boolean }>();
      for (const s of stations) {
        if (
          s.lng < west - lngPad ||
          s.lng > east + lngPad ||
          s.lat < south - latPad ||
          s.lat > north + latPad
        )
          continue;
        const inDong = locate(s.lng, s.lat) === 0;
        const entry = stationMap.get(s.name) ?? {
          lines: new Set<string>(),
          color: s.color ?? "#64748b",
          inDong: false,
        };
        if (s.sub) entry.lines.add(s.sub);
        if (s.color && entry.color === "#64748b") entry.color = s.color;
        if (inDong) entry.inDong = true;
        stationMap.set(s.name, entry);
      }

      const inside = (list: NamedPoint[]) => {
        const names: NamedPoint[] = [];
        for (const item of list) {
          if (item.lng < west || item.lng > east || item.lat < south || item.lat > north) continue;
          if (locate(item.lng, item.lat) === 0) names.push(item);
        }
        return names;
      };

      const points = {
        schools: cache.schools ? inside(schools) : null,
        hospitals: cache.hospitals ? inside(hospitals) : null,
        markets: cache.markets ? inside(markets) : null,
        culture: cache.culture ? inside(culture) : null,
      };
      const schoolNames = points.schools?.map((p) => p.name) ?? [];
      const hospitalNames = points.hospitals?.map((p) => p.name) ?? [];
      const marketNames = points.markets?.map((p) => p.name) ?? [];
      const cultureNames = points.culture?.map((p) => p.name) ?? [];

      const stationList = [...stationMap.entries()]
        .map(([name, info]) => ({
          name,
          lines: [...info.lines],
          color: info.color,
          inDong: info.inDong,
        }))
        .sort((a, b) => Number(b.inDong) - Number(a.inDong) || b.lines.length - a.lines.length);

      setState({
        code,
        summary: {
          points,
          dates,
          stationPoints: cache[useMetro ? "metroStations" : "regionalStations"]
            ? inside(stations)
            : null,
          stations: stationList,
          schools: schoolNames.length,
          schoolNames: schoolNames.slice(0, 4),
          hospitals: hospitalNames.length,
          hospitalNames: hospitalNames.slice(0, 4),
          markets: marketNames.length,
          marketNames: marketNames.slice(0, 4),
          culture: cultureNames.length,
          cultureNames: cultureNames.slice(0, 4),
        },
      });
    });

    return () => {
      cancelled = true;
    };
  }, [feature, code, regionId]);

  const current = code && state?.code === code ? state.summary : null;
  return { summary: current, loading: !!code && !current };
}
