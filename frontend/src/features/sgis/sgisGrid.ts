import { useEffect, useRef, useState } from "react";
import { GeoJsonLayer } from "@deck.gl/layers";
import { MaskExtension } from "@deck.gl/extensions";
import type { MaskExtensionProps } from "@deck.gl/extensions";
import type { Color } from "@deck.gl/core";
import type { FeatureCollection, MultiPolygon, Polygon, Position } from "geojson";
import type { Map as LibreMap } from "maplibre-gl";
import { formatCount } from "../../lib/format";
import type { MapPalette } from "../../lib/theme";
import { STAT_ALPHA, statClasses } from "../../lib/theme.ts";

const populationBins = [0, 1, 2000, 5000, 15000, 30000];
const sexBins = [0, 1, 1000, 2500, 7500, 15000];
export const SGIS_METRICS = {
  population: { label: "거주인구", unit: "명", bins: populationBins },
  male: { label: "남자 인구", unit: "명", bins: sexBins },
  female: { label: "여자 인구", unit: "명", bins: sexBins },
  meanAge: { label: "평균나이", unit: "세", bins: [0, 35, 40, 45, 50, 55] },
  density: { label: "인구밀도", unit: "명/㎢", bins: [0, 100, 500, 2000, 10000, 20000] },
  ageing: { label: "노령화지수", unit: "명/100명", bins: [0, 100, 150, 200, 300, 500] },
  oldDependency: { label: "노년부양비", unit: "명/100명", bins: [0, 15, 25, 35, 50, 75] },
  youngDependency: { label: "유년부양비", unit: "명/100명", bins: [0, 5, 10, 15, 20, 25] },
  households: { label: "총가구 수", unit: "가구", bins: [0, 1, 1000, 3000, 6000, 12000] },
  businesses: { label: "사업체 수", unit: "개", bins: [0, 1, 200, 500, 1500, 3000] },
  workers: { label: "사업체 종사자 수", unit: "명", bins: populationBins },
};
export type SgisMetric = keyof typeof SGIS_METRICS;
export type SgisMode = "dong" | "grid";
type SgisProperties = { name?: string; code?: string; value: number | null };
type Census = FeatureCollection<Polygon | MultiPolygon, SgisProperties>;
type DongSource = FeatureCollection<
  Polygon | MultiPolygon,
  { code: string; name: string; population: (number | null)[] }
>;
type DongMetrics = Record<Exclude<SgisMetric, "population">, Record<string, (number | null)[]>>;
type CensusIndex = { years: number[]; boundaryDate: string };
const censusBase = `${import.meta.env.BASE_URL}data/sgis-census/`;
export const SGIS_GRID_SCALES = {
  500: { label: "500m", minZoom: 9, bins: [0, 1, 50, 200, 1000, 2500] },
  1000: { label: "1km", minZoom: 0, bins: [0, 1, 100, 500, 2000, 5000] },
  100000: { label: "100km", minZoom: 0, bins: [0, 1, 10000, 100000, 1000000, 5000000] },
};
export type SgisGridScale = keyof typeof SGIS_GRID_SCALES;
type Bounds = [west: number, south: number, east: number, north: number];
type Tile = [id: string, ...bounds: Bounds];
type TileRows = [corners: Position[], population: (number | null)[]][];
const dongChoices = Object.keys(SGIS_METRICS) as SgisMetric[];
const gridPopulationOnly: SgisMetric[] = ["population"];
export const sgisBins = (mode: SgisMode, metric: SgisMetric, meters: SgisGridScale) =>
  mode === "dong" ? SGIS_METRICS[metric].bins : SGIS_GRID_SCALES[meters].bins;
export const formatSgisValue = (value: number, metric: SgisMetric) =>
  `${formatCount(value)}${SGIS_METRICS[metric].unit}`;
/** One stat-ramp colour per class (bins are class minimums), as drawn on the map and in the legend. */
export function sgisColors(bins: number[], palette: MapPalette): Color[] {
  return statClasses(bins.length, palette).map((color) => [...color, STAT_ALPHA]);
}
export const SGIS_MASK_ID = "sgis-region-mask";

async function loadJson(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(String(response.status));
  if (url.endsWith(".gzip")) {
    if (!response.body) throw new Error("Missing SGIS response body");
    return new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).json();
  }
  return response.json();
}

export function useSgisGrid(enabled: boolean, map: LibreMap | null) {
  const [index, setIndex] = useState<CensusIndex | null>(null);
  const [mode, setMode] = useState<SgisMode>("dong");
  const [meters, setMeters] = useState<SgisGridScale>(1000);
  const [viewport, setViewport] = useState<{ map: LibreMap; zoom: number; bounds: Bounds } | null>(
    null,
  );
  const [manifest, setManifest] = useState<{ meters: SgisGridScale; tiles: Tile[] } | null>(null);
  const [chosenYear, setYear] = useState<number | null>(null);
  const [dongMetric, setDongMetric] = useState<SgisMetric>("population");
  const [loaded, setLoaded] = useState<{ key: string; grid: Census } | null>(null);
  const dongSource = useRef<DongSource | null>(null);
  const dongMetrics = useRef<DongMetrics | null>(null);
  const gridCorners = useRef<Position[][] | null>(null);
  const tileCache = useRef(new Map<string, TileRows>());
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const years = index?.years ?? null;
  const year = chosenYear ?? years?.[0] ?? null;
  const metrics = mode === "dong" ? dongChoices : gridPopulationOnly;
  const metric = mode === "dong" ? dongMetric : "population";
  const minZoom = mode === "grid" ? SGIS_GRID_SCALES[meters].minZoom : 0;
  const fineGrid = minZoom > 0;
  const currentViewport = viewport && viewport.map === map ? viewport : null;
  const zoomRequired = fineGrid && currentViewport !== null && currentViewport.zoom < minZoom;
  const gridDirectory = `${censusBase}grid-${meters}m/`;
  let tileIds: string | null = null;
  if (fineGrid && currentViewport && manifest?.meters === meters && !zoomRequired) {
    const [west, south, east, north] = currentViewport.bounds;
    tileIds = manifest.tiles
      .filter(
        ([, left, bottom, right, top]) =>
          left <= east && right >= west && bottom <= north && top >= south,
      )
      .map(([id]) => id)
      .join(",");
  }
  const key = `${mode}/${year}/${metric}/${mode === "grid" ? meters : ""}/${tileIds ?? ""}`;
  const grid =
    enabled && !zoomRequired && (!fineGrid || tileIds !== null) && loaded?.key === key
      ? loaded.grid
      : null;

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
    if (!enabled || !fineGrid || manifest?.meters === meters) return;
    const controller = new AbortController();
    void loadJson(`${gridDirectory}index.json`, controller.signal)
      .then((tiles: Tile[]) => {
        if (!Array.isArray(tiles)) throw new Error("Invalid SGIS tile index");
        if (!controller.signal.aborted) setManifest({ meters, tiles });
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [enabled, fineGrid, meters, gridDirectory, manifest, attempt]);

  useEffect(() => {
    if (!enabled || years !== null) return;
    const controller = new AbortController();
    void loadJson(`${censusBase}index.json`, controller.signal)
      .then((index) => {
        if (
          !Array.isArray(index.years) ||
          !index.years.every(Number.isInteger) ||
          typeof index.boundaryDate !== "string"
        ) {
          throw new Error("Invalid SGIS index");
        }
        if (!controller.signal.aborted) setIndex(index);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [enabled, years, attempt]);

  useEffect(() => {
    if (!enabled || year === null || !years || grid || (fineGrid && tileIds === null)) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function loadFeatures(
      selectedYear: number,
      yearIndex: number,
    ): Promise<Census["features"]> {
      if (mode === "dong") {
        const [source, extra]: [DongSource, DongMetrics | null] = await Promise.all([
          dongSource.current ?? loadJson(`${censusBase}dongs.json.gzip`, signal),
          metric === "population"
            ? null
            : (dongMetrics.current ?? loadJson(`${censusBase}dong-metrics.json.gzip`, signal)),
        ]);
        if (!signal.aborted) {
          dongSource.current = source;
          if (extra) dongMetrics.current = extra;
        }
        return source.features.map((feature) => ({
          ...feature,
          properties: {
            name: feature.properties.name,
            code: feature.properties.code,
            value:
              (metric === "population"
                ? feature.properties.population[yearIndex]
                : extra?.[metric][feature.properties.code]?.[yearIndex]) ?? null,
          },
        }));
      }
      if (meters !== 1000) {
        const ids = fineGrid ? (tileIds ? tileIds.split(",") : []) : ["national"];
        const tiles = await Promise.all(
          ids.map(async (id) => {
            const url = `${gridDirectory}${id}.json.gzip`;
            const cached = tileCache.current.get(url);
            const rows: TileRows = cached ?? (await loadJson(url, signal));
            return [url, rows] as const;
          }),
        );
        if (!signal.aborted) tileCache.current = new Map(tiles);
        return tiles.flatMap(([, rows]) =>
          rows.flatMap(([corners, series]) => {
            const value = series[yearIndex] ?? null;
            return value === null ? [] : [cell(corners, value)];
          }),
        );
      }
      const [corners, population]: [Position[][], (number | null)[]] = await Promise.all([
        gridCorners.current ?? loadJson(`${censusBase}cells.json.gzip`, signal),
        loadJson(`${censusBase}grid-${selectedYear}.json`, signal),
      ]);
      if (corners.length !== population.length) throw new Error("Invalid SGIS grid length");
      if (!signal.aborted) gridCorners.current = corners;
      return corners.flatMap((points, index) =>
        population[index] === null ? [] : [cell(points, population[index])],
      );
    }
    void loadFeatures(year, years.indexOf(year))
      .then((features) => {
        if (!signal.aborted) {
          setError(false);
          setLoaded({ key, grid: { type: "FeatureCollection", features } });
        }
      })
      .catch(() => {
        if (!signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [
    enabled,
    year,
    years,
    mode,
    metric,
    key,
    grid,
    attempt,
    meters,
    fineGrid,
    tileIds,
    gridDirectory,
  ]);

  return {
    grid,
    /** Current map zoom while a fine grid is watched (for "줌 9부터 · 지금 7.4"). */
    zoom: currentViewport?.zoom ?? null,
    boundaryDate: index?.boundaryDate ?? null,
    mode,
    meters,
    minZoom,
    zoomRequired,
    selectMeters: (value: SgisGridScale) => {
      setError(false);
      setMeters(value);
    },
    selectMode: (value: SgisMode) => {
      setError(false);
      setMode(value);
    },
    years,
    year,
    metric,
    metrics,
    setMetric: (value: SgisMetric) => {
      setError(false);
      setDongMetric(value);
    },
    error,
    selectYear: (value: number) => {
      setError(false);
      setYear(value);
    },
    retry: () => {
      setError(false);
      setAttempt((value) => value + 1);
    },
  };
}

function cell(corners: Position[], value: number | null): Census["features"][number] {
  return {
    type: "Feature",
    properties: { value },
    geometry: { type: "Polygon", coordinates: [[...corners, corners[0]]] },
  };
}

export function sgisGridLayer(
  grid: Census,
  metric: SgisMetric,
  mode: SgisMode,
  meters: SgisGridScale,
  palette: MapPalette,
  /** Dong mode: called with the clicked 행정동 code. */
  onPick?: (code: string | null) => void,
) {
  const bins = sgisBins(mode, metric, meters);
  const colors = sgisColors(bins, palette);
  return new GeoJsonLayer<SgisProperties, MaskExtensionProps>({
    id: "sgis-grid",
    data: grid,
    pickable: true,
    onClick: (info) => {
      if (mode !== "dong" || !onPick) return false;
      onPick(info.object?.properties.code ?? null);
      return true;
    },
    extensions: [new MaskExtension()],
    maskId: SGIS_MASK_ID,
    maskByInstance: false,
    stroked: mode === "dong",
    getLineColor: [...palette.dongStroke, 70],
    getLineWidth: 0.7,
    lineWidthUnits: "pixels",
    getFillColor: ({ properties }) => {
      const { value } = properties;
      return value === null
        ? [0, 0, 0, 0]
        : colors[bins.findLastIndex((minimum) => value >= minimum)];
    },
    updateTriggers: { getFillColor: [metric, mode, meters, palette] },
  });
}
