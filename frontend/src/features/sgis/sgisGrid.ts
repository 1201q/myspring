import { useEffect, useRef, useState } from "react";
import { GeoJsonLayer } from "@deck.gl/layers";
import { MaskExtension } from "@deck.gl/extensions";
import type { MaskExtensionProps } from "@deck.gl/extensions";
import type { Color } from "@deck.gl/core";
import type { FeatureCollection, Polygon, Position } from "geojson";
import type { Map as LibreMap } from "maplibre-gl";
import { formatCount } from "../../lib/format";
import type { MapPalette } from "../../lib/theme";
import { STAT_ALPHA, statClasses } from "../../lib/theme.ts";

type SgisProperties = { value: number };
type Census = FeatureCollection<Polygon, SgisProperties>;
type CensusIndex = { years: number[]; boundaryDate: string };
const censusBase = `${import.meta.env.BASE_URL}data/sgis-census/`;
export const SGIS_GRID_SCALES = {
  100: { label: "100m", minZoom: 0, bins: [0, 1, 10, 50, 150, 500] },
  500: { label: "500m", minZoom: 9, bins: [0, 1, 50, 200, 1000, 2500] },
  1000: { label: "1km", minZoom: 0, bins: [0, 1, 100, 500, 2000, 5000] },
};
export type SgisGridScale = keyof typeof SGIS_GRID_SCALES;
type Bounds = [west: number, south: number, east: number, north: number];
type District = { code: string; bounds: Bounds };
type Tile = [id: string, ...bounds: Bounds];
type TileRows = [corners: Position[], population: (number | null)[]][];
const TILE_CACHE_LIMIT = 64;
export const formatSgisValue = (value: number) => `${formatCount(value)}명`;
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

export function useSgisGrid(
  enabled: boolean,
  map: LibreMap | null,
  playbackYear: number,
  district: District | null,
) {
  const [index, setIndex] = useState<CensusIndex | null>(null);
  const [scaleChoice, setScaleChoice] = useState<{
    districtCode: string | null;
    meters: SgisGridScale;
  } | null>(null);
  const districtCode = district?.code ?? null;
  const meters = scaleChoice?.districtCode === districtCode
    ? scaleChoice.meters
    : district ? 100 : 1000;
  const fineDistrict = meters === 100 ? district : null;
  const [viewport, setViewport] = useState<{ map: LibreMap; zoom: number; bounds: Bounds } | null>(
    null,
  );
  const [manifest, setManifest] = useState<{ meters: SgisGridScale; tiles: Tile[] } | null>(null);
  const [loaded, setLoaded] = useState<{ key: string; scope: string; grid: Census } | null>(null);
  const gridCorners = useRef<Position[][] | null>(null);
  const tileCache = useRef(new Map<string, TileRows>());
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const years = index?.years ?? null;
  const latestYear = years?.length ? Math.max(...years) : null;
  const requestedYear = latestYear === null ? null : Math.min(playbackYear, latestYear);
  const year = requestedYear !== null && years?.includes(requestedYear) ? requestedYear : null;
  const minZoom = SGIS_GRID_SCALES[meters].minZoom;
  const fineGrid = meters !== 1000;
  const currentViewport = viewport && viewport.map === map ? viewport : null;
  const zoomRequired = fineGrid && currentViewport !== null && currentViewport.zoom < minZoom;
  const gridDirectory = `${censusBase}grid-${meters}m/`;
  let tileIds: string | null = null;
  if (fineGrid && currentViewport && manifest?.meters === meters && !zoomRequired) {
    let [west, south, east, north] = currentViewport.bounds;
    if (fineDistrict) {
      const [left, bottom, right, top] = fineDistrict.bounds;
      west = Math.max(west, left);
      south = Math.max(south, bottom);
      east = Math.min(east, right);
      north = Math.min(north, top);
    }
    tileIds = manifest.tiles
      .filter(
        ([, left, bottom, right, top]) =>
          west <= east && south <= north &&
          left <= east && right >= west && bottom <= north && top >= south,
      )
      .map(([id]) => id)
      .join(",");
  }
  const scope = `${year}/${meters}/${fineGrid ? districtCode ?? "" : ""}`;
  const key = `${scope}/${tileIds ?? ""}`;
  const loadedKey = loaded?.key;
  // Keep the previous viewport's polygons until the next tiles are ready.
  const grid =
    enabled && !zoomRequired && (!fineGrid || tileIds !== null) && loaded?.scope === scope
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
    if (!enabled || year === null || !years || loadedKey === key ||
        (fineGrid && (zoomRequired || tileIds === null))) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function loadFeatures(
      selectedYear: number,
      yearIndex: number,
    ): Promise<Census["features"]> {
      if (meters !== 1000) {
        const ids = tileIds ? tileIds.split(",") : [];
        const tiles = await Promise.all(
          ids.map(async (id) => {
            const url = `${gridDirectory}${id}.json.gzip`;
            const cached = tileCache.current.get(url);
            const rows: TileRows = cached ?? (await loadJson(url, signal));
            return [url, rows] as const;
          }),
        );
        if (!signal.aborted) {
          const cache = tileCache.current;
          for (const [url, rows] of tiles) {
            cache.delete(url);
            cache.set(url, rows);
          }
          while (cache.size > TILE_CACHE_LIMIT) {
            const oldest = cache.keys().next();
            if (oldest.done) break;
            cache.delete(oldest.value);
          }
        }
        return tiles.flatMap(([, rows]) =>
          rows.flatMap(([corners, series]) => {
            const value = series[yearIndex] ?? null;
            if (value === null) return [];
            if (fineDistrict) {
              const [west, south, east, north] = fineDistrict.bounds;
              if (
                corners.every(([x]) => x < west) || corners.every(([x]) => x > east) ||
                corners.every(([, y]) => y < south) || corners.every(([, y]) => y > north)
              ) return [];
            }
            return [cell(corners, value)];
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
          setLoaded({ key, scope, grid: { type: "FeatureCollection", features } });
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
    key,
    scope,
    loadedKey,
    zoomRequired,
    attempt,
    meters,
    fineGrid,
    fineDistrict,
    tileIds,
    gridDirectory,
  ]);

  return {
    grid,
    /** Current map zoom while a fine grid is watched (for "줌 9부터 · 지금 7.4"). */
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

function cell(corners: Position[], value: number): Census["features"][number] {
  return {
    type: "Feature",
    properties: { value },
    geometry: { type: "Polygon", coordinates: [[...corners, corners[0]]] },
  };
}

export function sgisGridLayer(
  grid: Census,
  meters: SgisGridScale,
  palette: MapPalette,
) {
  const { bins } = SGIS_GRID_SCALES[meters];
  const colors = sgisColors(bins, palette);
  return new GeoJsonLayer<SgisProperties, MaskExtensionProps>({
    id: "sgis-grid",
    data: grid,
    pickable: true,
    extensions: [new MaskExtension()],
    maskId: SGIS_MASK_ID,
    maskByInstance: false,
    stroked: false,
    getFillColor: ({ properties }) =>
      colors[bins.findLastIndex((minimum) => properties.value >= minimum)],
    updateTriggers: { getFillColor: [meters, palette] },
  });
}
