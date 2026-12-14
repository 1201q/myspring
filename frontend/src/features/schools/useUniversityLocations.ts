import { useEffect, useMemo, useState } from "react";
import type { Feature, Point } from "geojson";
import { fetchJson } from "../../lib/fetchJson";
import { formatDate } from "../../lib/format";

export type UniversityEntry = {
  code: string;
  name: string;
  campus: string;
  level: string;
  address: string;
  foundation?: string;
  founded?: string;
  homepage?: string;
  students?: number;
  enrolled?: number;
  quota?: number;
  faculty?: number;
};

type UniversityData = {
  referenceDate: string;
  statsYear?: number;
  locations: { coordinates: [number, number]; schools: UniversityEntry[] }[];
};

const LOAD_ERROR = "대학교 위치를 불러오지 못했습니다.";

export function formatUniversityName({ name, campus }: Pick<UniversityEntry, "name" | "campus">) {
  return campus && campus !== "본교" && campus !== "분교" && !name.includes(campus)
    ? `${name} ${campus}`
    : name;
}

export function useUniversityLocations(
  enabled: boolean,
  locate: ((lng: number, lat: number) => number) | null,
) {
  const [data, setData] = useState<UniversityData | null>(null);
  const [failed, setFailed] = useState(false);
  const visibleLocations = useMemo(() => {
    if (!data || !locate) return null;
    const locations = data.locations.filter(({ coordinates: [lng, lat] }) => locate(lng, lat) >= 0);
    const byKey = new Map<string, UniversityEntry[]>();
    const points = locations.map<Feature<Point>>(({ coordinates, schools }, index) => {
      const cardKey = `univ:${schools[0]?.code ?? index}`;
      byKey.set(cardKey, schools);
      return {
        type: "Feature",
        geometry: { type: "Point", coordinates },
        properties: {
          cardKey,
          kind: "university",
          level: "대학",
          name: schools.map(formatUniversityName).join("\n"),
        },
      };
    });
    const count = locations.reduce((sum, location) => sum + location.schools.length, 0);
    return { points, byKey, count };
  }, [data, locate]);

  useEffect(() => {
    if (!enabled || data || failed) return;
    const controller = new AbortController();
    fetchJson<UniversityData>("/data/universities.json", {
      signal: controller.signal,
      timeout: 15000,
      error: LOAD_ERROR,
    })
      .then((result) => {
        if (controller.signal.aborted) return;
        if (!result.referenceDate || !Array.isArray(result.locations) || !result.locations.length) {
          throw new Error(LOAD_ERROR);
        }
        setData(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [enabled, data, failed]);

  return {
    points: visibleLocations?.points,
    byKey: visibleLocations?.byKey,
    referenceDate: formatDate(data?.referenceDate ?? null),
    statsYear: data?.statsYear ?? null,
    count: visibleLocations?.count,
    error: failed ? LOAD_ERROR : "",
    retry: () => setFailed(false),
  };
}
