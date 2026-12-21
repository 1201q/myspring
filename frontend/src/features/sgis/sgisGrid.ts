import { useEffect, useRef, useState } from "react";
import { GeoJsonLayer } from "@deck.gl/layers";
import type { Color } from "@deck.gl/core";
import type { FeatureCollection, Polygon, Position } from "geojson";
import type { Map as LibreMap } from "maplibre-gl";
import { formatCount } from "../../lib/format.ts";
import type { MapPalette } from "../../lib/theme";
import { statClasses } from "../../lib/theme.ts";

export type SgisMetric = "population" | "workers" | "businesses" | "jobRatio";
export type SgisProperties = {
  value: number;
  population?: number | null;
  workers?: number | null;
  businesses?: number | null;
};
type Census = FeatureCollection<Polygon, SgisProperties>;
type CensusIndex = { years: number[]; boundaryDate?: string };
const censusBase = `${import.meta.env?.BASE_URL ?? "/"}data/sgis-census/`;
const economyBase = `${censusBase}economy/`;

export const SGIS_METRICS: Record<
  SgisMetric,
  { label: string; optionLabel: string; unit: string }
> = {
  population: { label: "거주인구", optionLabel: "거주인구", unit: "명/칸" },
  workers: { label: "종사자 수", optionLabel: "종사자 수", unit: "명/칸" },
  businesses: { label: "사업체 수", optionLabel: "사업체 수", unit: "개/칸" },
  jobRatio: { label: "직주비", optionLabel: "직주비 (종사자/인구)", unit: "종사자/인구" },
};

export const SGIS_GRID_SCALES = {
  100: { label: "100m", minZoom: 0, bins: [0, 1, 80, 250, 500, 800] },
  500: { label: "500m", minZoom: 9, bins: [0, 1, 250, 1500, 4500, 9000] },
  1000: { label: "1km", minZoom: 0, bins: [0, 1, 500, 5000, 15000, 30000] },
};
export type SgisGridScale = keyof typeof SGIS_GRID_SCALES;

const ECONOMY_BINS: Record<"workers" | "businesses", Record<SgisGridScale, number[]>> = {
  workers: {
    100: [0, 1, 20, 60, 150, 500],
    500: [0, 1, 50, 250, 1000, 3000],
    1000: [0, 1, 100, 600, 2500, 10000],
  },
  businesses: {
    100: [0, 1, 10, 25, 50, 100],
    500: [0, 1, 20, 80, 250, 750],
    1000: [0, 1, 30, 150, 500, 2000],
  },
};

export const JOB_RATIO_THRESHOLDS = [0.25, 0.5, 0.8, 1.25, 2.5, 5] as const;

const GRID_FILL_ALPHA = 128;
type Bounds = [west: number, south: number, east: number, north: number];
type District = { code: string; bounds: Bounds };
type Tile = [id: string, ...bounds: Bounds];
type PopTileRows = [corners: Position[], population: (number | null)[]][];
type EcoTileRows = [
  corners: Position[],
  workers: (number | null)[],
  businesses: (number | null)[],
][];
const TILE_CACHE_LIMIT = 64;

export function jobRatioValue(workers: number | null, population: number | null): number | null {
  const hasWorkers = workers !== null && workers > 0;
  const hasPop = population !== null && population > 0;
  if (!hasWorkers && !hasPop) return null;
  if (hasWorkers && !hasPop) return Infinity;
  if (!hasWorkers && hasPop) return 0;
  return workers! / population!;
}

export function jobRatioClass(ratio: number): number {
  if (!Number.isFinite(ratio)) return JOB_RATIO_THRESHOLDS.length;
  for (let i = 0; i < JOB_RATIO_THRESHOLDS.length; i++) {
    if (ratio < JOB_RATIO_THRESHOLDS[i]) return i;
  }
  return JOB_RATIO_THRESHOLDS.length;
}

export function jobRatioLabel(ratio: number): string {
  if (!Number.isFinite(ratio)) return "업무 전용";
  if (ratio === 0) return "주거 전용";
  if (ratio >= 5) return "업무·상업 집중";
  if (ratio >= 2.5) return "업무·상업 우세";
  if (ratio >= 1.25) return "업무·복합";
  if (ratio >= 0.8) return "직주 균형";
  if (ratio >= 0.5) return "주거·복합";
  return "주거 중심";
}

export function formatSgisValue(value: number, metric: SgisMetric = "population"): string {
  if (metric === "jobRatio") {
    if (!Number.isFinite(value)) return "업무 전용";
    if (value === 0) return "주거 전용";
    return `${value.toFixed(value >= 10 ? 1 : 2)}배`;
  }
  if (metric === "businesses") return value === 0 ? "비공개(소수)" : `${formatCount(value)}개`;
  if (metric === "workers") return value === 0 ? "비공개(소수)" : `${formatCount(value)}명`;
  return `${formatCount(value)}명`;
}

export function sgisBins(metric: SgisMetric, meters: SgisGridScale): number[] {
  if (metric === "population") return SGIS_GRID_SCALES[meters].bins;
  if (metric === "workers" || metric === "businesses") return ECONOMY_BINS[metric][meters];
  return [...JOB_RATIO_THRESHOLDS];
}

/** One colour per class as drawn on the map and in the legend. */
export function sgisColors(
  metric: SgisMetric,
  meters: SgisGridScale,
  palette: MapPalette,
): Color[] {
  if (metric === "jobRatio") {
    return [
      ...[...palette.statDown].reverse(),
      palette.dong[3],
      palette.stat[1],
      palette.stat[2],
      palette.stat[4],
    ].map((color) => [...color, GRID_FILL_ALPHA]);
  }
  const bins = sgisBins(metric, meters);
  return statClasses(bins.length, palette.stat).map((color) => [...color, GRID_FILL_ALPHA]);
}

async function loadJson(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(String(response.status));
  if (url.endsWith(".gzip")) {
    if (!response.body) throw new Error("Missing SGIS response body");
    return new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).json();
  }
  return response.json();
}

function cornerKey(corners: Position[]): string {
  return `${corners[0][0]},${corners[0][1]}`;
}

function inDistrict(corners: Position[], district: District | null): boolean {
  if (!district) return true;
  const [west, south, east, north] = district.bounds;
  return !(
    corners.every(([x]) => x < west) ||
    corners.every(([x]) => x > east) ||
    corners.every(([, y]) => y < south) ||
    corners.every(([, y]) => y > north)
  );
}

function visibleTileIds(
  tiles: Tile[] | undefined,
  bounds: Bounds,
  fineDistrict: District | null,
): string | null {
  if (!tiles) return null;
  let [west, south, east, north] = bounds;
  if (fineDistrict) {
    const [left, bottom, right, top] = fineDistrict.bounds;
    west = Math.max(west, left);
    south = Math.max(south, bottom);
    east = Math.min(east, right);
    north = Math.min(north, top);
  }
  return tiles
    .filter(
      ([, left, bottom, right, top]) =>
        west <= east &&
        south <= north &&
        left <= east &&
        right >= west &&
        bottom <= north &&
        top >= south,
    )
    .map(([id]) => id)
    .join(",");
}

async function fetchTiles<T>(
  directory: string,
  tileIds: string,
  cache: Map<string, T>,
  signal: AbortSignal,
): Promise<T[]> {
  const ids = tileIds ? tileIds.split(",") : [];
  const entries = await Promise.all(
    ids.map(async (id) => {
      const url = `${directory}${id}.json.gzip`;
      const cached = cache.get(url);
      const rows: T = cached ?? (await loadJson(url, signal));
      return [url, rows] as const;
    }),
  );
  if (!signal.aborted) {
    for (const [url, rows] of entries) {
      cache.delete(url);
      cache.set(url, rows);
    }
    while (cache.size > TILE_CACHE_LIMIT) {
      const oldest = cache.keys().next();
      if (oldest.done) break;
      cache.delete(oldest.value);
    }
  }
  return entries.map(([, rows]) => rows);
}

export function useSgisGrid(
  enabled: boolean,
  map: LibreMap | null,
  playbackYear: number,
  district: District | null,
) {
  const [metric, setMetric] = useState<SgisMetric>("population");
  const [popIndex, setPopIndex] = useState<CensusIndex | null>(null);
  const [ecoIndex, setEcoIndex] = useState<CensusIndex | null>(null);
  const [scaleChoice, setScaleChoice] = useState<{
    districtCode: string | null;
    meters: SgisGridScale;
  } | null>(null);
  const districtCode = district?.code ?? null;
  const meters =
    scaleChoice?.districtCode === districtCode ? scaleChoice.meters : district ? 100 : 1000;
  const fineDistrict = meters === 100 ? district : null;
  const [viewport, setViewport] = useState<{ map: LibreMap; zoom: number; bounds: Bounds } | null>(
    null,
  );
  const [popManifest, setPopManifest] = useState<{ meters: SgisGridScale; tiles: Tile[] } | null>(
    null,
  );
  const [ecoManifest, setEcoManifest] = useState<{ meters: SgisGridScale; tiles: Tile[] } | null>(
    null,
  );
  const [loaded, setLoaded] = useState<{ key: string; scope: string; grid: Census } | null>(null);
  const popCorners = useRef<Position[][] | null>(null);
  const ecoCorners = useRef<Position[][] | null>(null);
  const popTileCache = useRef(new Map<string, PopTileRows>());
  const ecoTileCache = useRef(new Map<string, EcoTileRows>());
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const needsPop = metric === "population" || metric === "jobRatio";
  const needsEco = metric === "workers" || metric === "businesses" || metric === "jobRatio";

  const years =
    needsPop && needsEco
      ? popIndex && ecoIndex
        ? popIndex.years.filter((y) => ecoIndex.years.includes(y))
        : null
      : needsEco
        ? (ecoIndex?.years ?? null)
        : (popIndex?.years ?? null);
  const latestYear = years?.length ? Math.max(...years) : null;
  const requestedYear = latestYear === null ? null : Math.min(playbackYear, latestYear);
  const year = requestedYear !== null && years?.includes(requestedYear) ? requestedYear : null;
  const minZoom = SGIS_GRID_SCALES[meters].minZoom;
  const fineGrid = meters !== 1000;
  const currentViewport = viewport && viewport.map === map ? viewport : null;
  const zoomRequired = fineGrid && currentViewport !== null && currentViewport.zoom < minZoom;

  const popGridDir = `${censusBase}grid-${meters}m/`;
  const ecoGridDir = `${economyBase}grid-${meters}m/`;

  const popTileIds =
    fineGrid && needsPop && currentViewport && popManifest?.meters === meters && !zoomRequired
      ? visibleTileIds(popManifest.tiles, currentViewport.bounds, fineDistrict)
      : null;
  const ecoTileIds =
    fineGrid && needsEco && currentViewport && ecoManifest?.meters === meters && !zoomRequired
      ? visibleTileIds(ecoManifest.tiles, currentViewport.bounds, fineDistrict)
      : null;

  const tilesReady =
    !fineGrid || ((!needsPop || popTileIds !== null) && (!needsEco || ecoTileIds !== null));
  const scope = `${metric}/${year}/${meters}/${fineGrid ? (districtCode ?? "") : ""}`;
  const key = `${scope}/${popTileIds ?? ""}|${ecoTileIds ?? ""}`;
  const loadedKey = loaded?.key;
  const grid =
    enabled && !zoomRequired && tilesReady && loaded?.scope === scope ? loaded.grid : null;

  useEffect(() => {
    if (!enabled || !fineGrid || !map) return;
    const update = () => {
      const bounds = map.getBounds();
      setViewport({
        map,
        zoom: map.getZoom(),
        bounds: [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()],
      });
    };
    update();
    map.on("moveend", update);
    map.on("resize", update);
    return () => {
      map.off("moveend", update);
      map.off("resize", update);
    };
  }, [enabled, fineGrid, map]);

  useEffect(() => {
    if (!enabled || !needsPop || popIndex !== null) return;
    const controller = new AbortController();
    void loadJson(`${censusBase}index.json`, controller.signal)
      .then((index) => {
        if (!Array.isArray(index.years) || !index.years.every(Number.isInteger))
          throw new Error("Invalid SGIS index");
        if (!controller.signal.aborted) setPopIndex(index);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [enabled, needsPop, popIndex, attempt]);

  useEffect(() => {
    if (!enabled || !needsEco || ecoIndex !== null) return;
    const controller = new AbortController();
    void loadJson(`${economyBase}index.json`, controller.signal)
      .then((index) => {
        if (!Array.isArray(index.years) || !index.years.every(Number.isInteger))
          throw new Error("Invalid SGIS economy index");
        if (!controller.signal.aborted) setEcoIndex(index);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [enabled, needsEco, ecoIndex, attempt]);

  useEffect(() => {
    if (!enabled || !fineGrid || !needsPop || popManifest?.meters === meters) return;
    const controller = new AbortController();
    void loadJson(`${popGridDir}index.json`, controller.signal)
      .then((tiles: Tile[]) => {
        if (!Array.isArray(tiles)) throw new Error("Invalid SGIS tile index");
        if (!controller.signal.aborted) setPopManifest({ meters, tiles });
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [enabled, fineGrid, needsPop, meters, popGridDir, popManifest, attempt]);

  useEffect(() => {
    if (!enabled || !fineGrid || !needsEco || ecoManifest?.meters === meters) return;
    const controller = new AbortController();
    void loadJson(`${ecoGridDir}index.json`, controller.signal)
      .then((tiles: Tile[]) => {
        if (!Array.isArray(tiles)) throw new Error("Invalid SGIS economy tile index");
        if (!controller.signal.aborted) setEcoManifest({ meters, tiles });
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [enabled, fineGrid, needsEco, meters, ecoGridDir, ecoManifest, attempt]);

  useEffect(() => {
    if (!enabled || year === null || loadedKey === key || zoomRequired || !tilesReady) return;
    const popYearIdx = popIndex?.years.indexOf(year) ?? -1;
    const ecoYearIdx = ecoIndex?.years.indexOf(year) ?? -1;
    if ((needsPop && popYearIdx < 0) || (needsEco && ecoYearIdx < 0)) return;
    const controller = new AbortController();
    const { signal } = controller;

    async function loadFeatures(): Promise<Census["features"]> {
      if (metric === "population") {
        if (fineGrid) {
          const tiles = await fetchTiles(
            popGridDir,
            popTileIds ?? "",
            popTileCache.current,
            signal,
          );
          return tiles.flatMap((rows) =>
            rows.flatMap(([corners, series]) => {
              const value = series[popYearIdx] ?? null;
              if (value === null || !inDistrict(corners, fineDistrict)) return [];
              return [cell(corners, { value, population: value })];
            }),
          );
        }
        const [corners, population]: [Position[][], (number | null)[]] = await Promise.all([
          popCorners.current ?? loadJson(`${censusBase}cells.json.gzip`, signal),
          loadJson(`${censusBase}grid-${year}.json`, signal),
        ]);
        if (corners.length !== population.length) throw new Error("Invalid SGIS grid length");
        if (!signal.aborted) popCorners.current = corners;
        return corners.flatMap((points, index) =>
          population[index] === null
            ? []
            : [cell(points, { value: population[index], population: population[index] })],
        );
      }

      if (metric === "workers" || metric === "businesses") {
        if (fineGrid) {
          const tiles = await fetchTiles(
            ecoGridDir,
            ecoTileIds ?? "",
            ecoTileCache.current,
            signal,
          );
          return tiles.flatMap((rows) =>
            rows.flatMap(([corners, wSeries, bSeries]) => {
              const w = wSeries[ecoYearIdx] ?? null;
              const b = bSeries[ecoYearIdx] ?? null;
              const value = metric === "workers" ? w : b;
              if (value === null || !inDistrict(corners, fineDistrict)) return [];
              return [cell(corners, { value, workers: w, businesses: b })];
            }),
          );
        }
        const [corners, workers, businesses]: [Position[][], (number | null)[], (number | null)[]] =
          await Promise.all([
            ecoCorners.current ?? loadJson(`${economyBase}cells.json.gzip`, signal),
            loadJson(`${economyBase}workers-${year}.json`, signal),
            loadJson(`${economyBase}businesses-${year}.json`, signal),
          ]);
        if (corners.length !== workers.length || corners.length !== businesses.length)
          throw new Error("Invalid SGIS economy grid length");
        if (!signal.aborted) ecoCorners.current = corners;
        return corners.flatMap((points, index) => {
          const w = workers[index];
          const b = businesses[index];
          const value = metric === "workers" ? w : b;
          return value === null ? [] : [cell(points, { value, workers: w, businesses: b })];
        });
      }

      // jobRatio: join population and economy cells by exact 6-decimal SW corner key.
      const joined = new Map<
        string,
        {
          corners: Position[];
          population: number | null;
          workers: number | null;
          businesses: number | null;
        }
      >();
      if (fineGrid) {
        const [pTiles, eTiles] = await Promise.all([
          fetchTiles(popGridDir, popTileIds ?? "", popTileCache.current, signal),
          fetchTiles(ecoGridDir, ecoTileIds ?? "", ecoTileCache.current, signal),
        ]);
        for (const rows of pTiles) {
          for (const [corners, series] of rows) {
            const p = series[popYearIdx] ?? null;
            if (p === null || !inDistrict(corners, fineDistrict)) continue;
            joined.set(cornerKey(corners), {
              corners,
              population: p,
              workers: null,
              businesses: null,
            });
          }
        }
        for (const rows of eTiles) {
          for (const [corners, wSeries, bSeries] of rows) {
            const w = wSeries[ecoYearIdx] ?? null;
            const b = bSeries[ecoYearIdx] ?? null;
            if ((w === null && b === null) || !inDistrict(corners, fineDistrict)) continue;
            const k = cornerKey(corners);
            const existing = joined.get(k);
            if (existing) {
              existing.workers = w;
              existing.businesses = b;
            } else {
              joined.set(k, { corners, population: null, workers: w, businesses: b });
            }
          }
        }
      } else {
        const [pCorners, pVals, eCorners, wVals, bVals]: [
          Position[][],
          (number | null)[],
          Position[][],
          (number | null)[],
          (number | null)[],
        ] = await Promise.all([
          popCorners.current ?? loadJson(`${censusBase}cells.json.gzip`, signal),
          loadJson(`${censusBase}grid-${year}.json`, signal),
          ecoCorners.current ?? loadJson(`${economyBase}cells.json.gzip`, signal),
          loadJson(`${economyBase}workers-${year}.json`, signal),
          loadJson(`${economyBase}businesses-${year}.json`, signal),
        ]);
        if (!signal.aborted) {
          popCorners.current = pCorners;
          ecoCorners.current = eCorners;
        }
        for (let i = 0; i < pCorners.length; i++) {
          const p = pVals[i];
          if (p === null) continue;
          joined.set(cornerKey(pCorners[i]), {
            corners: pCorners[i],
            population: p,
            workers: null,
            businesses: null,
          });
        }
        for (let i = 0; i < eCorners.length; i++) {
          const w = wVals[i];
          const b = bVals[i];
          if (w === null && b === null) continue;
          const k = cornerKey(eCorners[i]);
          const existing = joined.get(k);
          if (existing) {
            existing.workers = w;
            existing.businesses = b;
          } else {
            joined.set(k, { corners: eCorners[i], population: null, workers: w, businesses: b });
          }
        }
      }

      const features: Census["features"] = [];
      for (const entry of joined.values()) {
        const ratio = jobRatioValue(entry.workers, entry.population);
        if (ratio === null) continue;
        features.push(
          cell(entry.corners, {
            value: ratio,
            population: entry.population,
            workers: entry.workers,
            businesses: entry.businesses,
          }),
        );
      }
      return features;
    }

    void loadFeatures()
      .then((features) => {
        if (!signal.aborted) {
          setError(false);
          setLoaded({ key, scope, grid: { type: "FeatureCollection", features } });
        }
      })
      .catch(() => {
        if (!signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [
    enabled,
    metric,
    year,
    popIndex,
    ecoIndex,
    needsPop,
    needsEco,
    key,
    scope,
    loadedKey,
    zoomRequired,
    tilesReady,
    attempt,
    fineGrid,
    fineDistrict,
    popTileIds,
    ecoTileIds,
    popGridDir,
    ecoGridDir,
  ]);

  return {
    metric,
    selectMetric: (next: SgisMetric) => {
      setError(false);
      setMetric(next);
    },
    grid,
    zoom: currentViewport?.zoom ?? null,
    meters,
    hasDistrict: district !== null,
    minZoom,
    zoomRequired,
    selectMeters: (value: SgisGridScale) => {
      setError(false);
      if (value !== 100 || district) setScaleChoice({ districtCode, meters: value });
    },
    years,
    year,
    playbackYear,
    error,
    retry: () => {
      setError(false);
      setAttempt((value) => value + 1);
    },
  };
}

function cell(corners: Position[], properties: SgisProperties): Census["features"][number] {
  return {
    type: "Feature",
    properties,
    geometry: { type: "Polygon", coordinates: [[...corners, corners[0]]] },
  };
}

export function sgisGridLayer(
  grid: Census,
  metric: SgisMetric,
  meters: SgisGridScale,
  palette: MapPalette,
  beforeId: string,
  muted: boolean,
  fillOpacity = 0.75,
) {
  const bins = sgisBins(metric, meters);
  const fillAlpha = Math.round(fillOpacity * 255);
  const colors = sgisColors(metric, meters, palette).map((c): [number, number, number, number] => {
    const a = c[3] ?? 255;
    return [c[0], c[1], c[2], a <= 40 ? a : fillAlpha];
  });
  return new GeoJsonLayer<SgisProperties, { beforeId: string }>({
    id: "sgis-grid",
    opacity: muted ? 0.28 : 1,
    beforeId,
    data: grid,
    pickable: true,
    stroked: true,
    getLineColor: [...palette.dongStroke, 36],
    getLineWidth: 0.6,
    lineWidthUnits: "pixels",
    getFillColor: ({ properties }) =>
      metric === "jobRatio"
        ? colors[jobRatioClass(properties.value)]
        : colors[
            Math.max(
              0,
              bins.findLastIndex((minimum) => properties.value >= minimum),
            )
          ],
    updateTriggers: { getFillColor: [metric, meters, palette, fillOpacity] },
  });
}
