import { useEffect, useMemo, useState } from "react";
import type { Color } from "@deck.gl/core";
import type {
  ExpressionSpecification,
  FilterSpecification,
  Map as LibreMap,
  MapSourceDataEvent,
} from "maplibre-gl";
import { dataUrl } from "../../lib/dataUrl.ts";
import { formatCount } from "../../lib/format.ts";
import { ensurePmtilesProtocol, pmtilesSourceUrl } from "../../lib/pmtilesProtocol.ts";
import type { MapPalette } from "../../lib/theme";
import { statClasses } from "../../lib/theme.ts";

export type SgisMetric = "population" | "workers" | "businesses" | "jobRatio";
export type SgisProperties = {
  value: number;
  population?: number | null;
  workers?: number | null;
  businesses?: number | null;
};
type CensusIndex = { years: number[]; boundaryDate?: string };

const INDEX_PATH = "/data/sgis-census/index.json";
const PMTILES_PATH = "/data/sgis-census/sgis-census.pmtiles";

export const SGIS_FILL_LAYER = "sgis-grid-fill";
export const SGIS_LINE_LAYER = "sgis-grid-line";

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
  100: { label: "100m", minZoom: 12, bins: [0, 1, 80, 250, 500, 800] },
  500: { label: "500m", minZoom: 9, bins: [0, 1, 250, 1500, 4500, 9000] },
  1000: { label: "1km", minZoom: 0, bins: [0, 1, 500, 5000, 15000, 30000] },
};
export type SgisGridScale = keyof typeof SGIS_GRID_SCALES;

const SOURCE_BY_METERS: Record<
  SgisGridScale,
  { sourceId: string; sourceLayer: string; minzoom: number; maxzoom: number }
> = {
  1000: { sourceId: "sgis-grid-1000", sourceLayer: "grid_1000", minzoom: 5, maxzoom: 8 },
  500: { sourceId: "sgis-grid-500", sourceLayer: "grid_500", minzoom: 9, maxzoom: 11 },
  100: { sourceId: "sgis-grid-100", sourceLayer: "grid_100", minzoom: 12, maxzoom: 12 },
};
export const SGIS_SOURCES = new Set(Object.values(SOURCE_BY_METERS).map((s) => s.sourceId));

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
let cachedIndex: CensusIndex | null = null;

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
      palette.stat[3],
    ].map(([r, g, b]) => [r, g, b, GRID_FILL_ALPHA]);
  }
  const bins = sgisBins(metric, meters);
  return [
    [...palette.dong[3], 40],
    ...statClasses(bins.length - 1, palette.stat).map(
      ([r, g, b]): Color => [r, g, b, GRID_FILL_ALPHA],
    ),
  ];
}

function colorRgba(c: Color, fillOpacity: number): string {
  const a = c[3] ?? 255;
  const alpha = a <= 40 ? +(a / 255).toFixed(3) : +fillOpacity.toFixed(3);
  return `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${alpha})`;
}

function buildFillExpression(
  metric: SgisMetric,
  meters: SgisGridScale,
  year: number,
  palette: MapPalette,
  fillOpacity: number,
): ExpressionSpecification {
  const yy = String(year).slice(2);
  const colors = sgisColors(metric, meters, palette).map((c) => colorRgba(c, fillOpacity));
  if (metric === "jobRatio") {
    const wProp = `w${yy}`;
    const pProp = `p${yy}`;
    return [
      "case",
      ["all", [">", ["coalesce", ["get", wProp], 0], 0], ["<=", ["coalesce", ["get", pProp], 0], 0]],
      colors[6],
      ["all", ["<=", ["coalesce", ["get", wProp], 0], 0], [">", ["coalesce", ["get", pProp], 0], 0]],
      colors[0],
      [
        "step",
        ["/", ["number", ["get", wProp]], ["number", ["get", pProp]]],
        colors[0],
        ...JOB_RATIO_THRESHOLDS.flatMap((t, i) => [t, colors[i + 1]]),
      ],
    ];
  }
  const prop = metric === "population" ? `p${yy}` : metric === "workers" ? `w${yy}` : `b${yy}`;
  const bins = sgisBins(metric, meters);
  return [
    "step",
    ["number", ["get", prop]],
    colors[0],
    ...bins.slice(1).flatMap((min, i) => [min, colors[i + 1]]),
  ];
}

function buildFilter(
  regionId: string,
  areaCode: string | null,
  metric: SgisMetric,
  year: number,
): FilterSpecification {
  const yy = String(year).slice(2);
  const adminFilter: FilterSpecification = areaCode
    ? ["any", ["==", ["get", "a"], areaCode], ["==", ["get", "p"], areaCode]]
    : ["==", ["get", "r"], regionId];
  const metricFilter: FilterSpecification =
    metric === "jobRatio"
      ? [
          "any",
          [">", ["coalesce", ["get", `w${yy}`], 0], 0],
          [">", ["coalesce", ["get", `p${yy}`], 0], 0],
        ]
      : [
          "has",
          metric === "population" ? `p${yy}` : metric === "workers" ? `w${yy}` : `b${yy}`,
        ];
  return ["all", adminFilter, metricFilter];
}

export function pickSgisCell(
  map: LibreMap,
  x: number,
  y: number,
  metric: SgisMetric,
  year: number | null,
): SgisProperties | null {
  if (year === null || !map.getLayer(SGIS_FILL_LAYER)) return null;
  const hit = map.queryRenderedFeatures([x, y], { layers: [SGIS_FILL_LAYER] })[0];
  if (!hit?.properties) return null;
  const yy = String(year).slice(2);
  const rawP = hit.properties[`p${yy}`];
  const rawW = hit.properties[`w${yy}`];
  const rawB = hit.properties[`b${yy}`];
  const population = typeof rawP === "number" ? rawP : null;
  const workers = typeof rawW === "number" ? rawW : null;
  const businesses = typeof rawB === "number" ? rawB : null;
  const value =
    metric === "population"
      ? population
      : metric === "workers"
        ? workers
        : metric === "businesses"
          ? businesses
          : jobRatioValue(workers, population);
  if (value === null) return null;
  return { value, population, workers, businesses };
}

export function useSgisGrid(
  enabled: boolean,
  map: LibreMap | null,
  playbackYear: number,
  regionId: string,
  areaCode: string | null,
  palette: MapPalette,
  beforeId: string,
  muted: boolean,
  fillOpacity = 0.75,
) {
  const [metric, setMetric] = useState<SgisMetric>("population");
  const [indexData, setIndexData] = useState<CensusIndex | null>(() => cachedIndex);
  const [scaleChoice, setScaleChoice] = useState<{
    districtCode: string | null;
    meters: SgisGridScale;
  } | null>(null);
  const [zoom, setZoom] = useState<number | null>(() => (map ? map.getZoom() : null));
  const [tileState, setTileState] = useState<{ key: string; ready: boolean } | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const meters: SgisGridScale =
    scaleChoice?.districtCode === areaCode ? scaleChoice.meters : areaCode ? 100 : 1000;
  const minZoom = SGIS_GRID_SCALES[meters].minZoom;
  const zoomRequired = minZoom > 0 && zoom !== null && zoom < minZoom;

  const years = indexData?.years ?? null;
  const latestYear = years?.length ? Math.max(...years) : null;
  const requestedYear = latestYear === null ? null : Math.min(playbackYear, latestYear);
  const year = requestedYear !== null && years?.includes(requestedYear) ? requestedYear : null;

  // Load 72B index.json once
  useEffect(() => {
    if (!enabled || indexData !== null) return;
    const controller = new AbortController();
    fetch(dataUrl(INDEX_PATH), { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error("Failed to load SGIS index");
        return res.json() as Promise<CensusIndex>;
      })
      .then((idx) => {
        if (!Array.isArray(idx.years) || !idx.years.every(Number.isInteger)) {
          throw new Error("Invalid SGIS index");
        }
        if (!controller.signal.aborted) {
          cachedIndex = idx;
          setError(false);
          setIndexData(idx);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [enabled, indexData, attempt]);

  // Track map zoom for minZoom gate
  useEffect(() => {
    if (!enabled || !map) return;
    const sync = () => setZoom(map.getZoom());
    sync();
    map.on("zoom", sync);
    map.on("moveend", sync);
    return () => {
      map.off("zoom", sync);
      map.off("moveend", sync);
    };
  }, [enabled, map]);

  const active = Boolean(enabled && !zoomRequired && year !== null);
  const sourceSpec = SOURCE_BY_METERS[meters];
  const stateKey = `${regionId}/${areaCode ?? "all"}/${meters}/${metric}/${year ?? ""}/${attempt}`;

  const filter = useMemo(
    () => (year !== null ? buildFilter(regionId, areaCode, metric, year) : null),
    [regionId, areaCode, metric, year],
  );
  const fillColor = useMemo(
    () =>
      year !== null ? buildFillExpression(metric, meters, year, palette, fillOpacity) : "transparent",
    [metric, meters, year, palette, fillOpacity],
  );
  const lineColor = `rgba(${palette.dongStroke[0]}, ${palette.dongStroke[1]}, ${palette.dongStroke[2]}, 0.14)`;
  const layerOpacity = muted ? 0.28 : 1;

  // Mount PMTiles vector sources once while SGIS grid is enabled
  useEffect(() => {
    if (!enabled || !map) return;
    ensurePmtilesProtocol();
    const tileUrl = `${pmtilesSourceUrl(PMTILES_PATH)}/{z}/{x}/{y}`;
    for (const spec of Object.values(SOURCE_BY_METERS)) {
      if (!map.getSource(spec.sourceId)) {
        map.addSource(spec.sourceId, {
          type: "vector",
          tiles: [tileUrl],
          minzoom: spec.minzoom,
          maxzoom: spec.maxzoom,
        });
      }
    }
    return () => {
      if (map.getLayer(SGIS_LINE_LAYER)) map.removeLayer(SGIS_LINE_LAYER);
      if (map.getLayer(SGIS_FILL_LAYER)) map.removeLayer(SGIS_FILL_LAYER);
      for (const spec of Object.values(SOURCE_BY_METERS)) {
        if (map.getSource(spec.sourceId)) map.removeSource(spec.sourceId);
      }
    };
  }, [enabled, map, attempt]);

  // Mount/re-mount fill & border layers when scale (`meters`) or `active` changes
  useEffect(() => {
    if (!active || !map || !filter || !map.getSource(sourceSpec.sourceId)) {
      if (map?.getLayer(SGIS_LINE_LAYER)) map.removeLayer(SGIS_LINE_LAYER);
      if (map?.getLayer(SGIS_FILL_LAYER)) map.removeLayer(SGIS_FILL_LAYER);
      return;
    }
    if (map.getLayer(SGIS_LINE_LAYER)) map.removeLayer(SGIS_LINE_LAYER);
    if (map.getLayer(SGIS_FILL_LAYER)) map.removeLayer(SGIS_FILL_LAYER);

    const anchor = map.getLayer(beforeId) ? beforeId : undefined;
    map.addLayer(
      {
        id: SGIS_FILL_LAYER,
        type: "fill",
        source: sourceSpec.sourceId,
        "source-layer": sourceSpec.sourceLayer,
        filter,
        paint: {
          "fill-color": fillColor,
          "fill-opacity": layerOpacity,
        },
      },
      anchor,
    );
    map.addLayer(
      {
        id: SGIS_LINE_LAYER,
        type: "line",
        source: sourceSpec.sourceId,
        "source-layer": sourceSpec.sourceLayer,
        filter,
        paint: {
          "line-color": lineColor,
          "line-width": 0.6,
          "line-opacity": layerOpacity,
        },
      },
      anchor,
    );
    return () => {
      if (map.getLayer(SGIS_LINE_LAYER)) map.removeLayer(SGIS_LINE_LAYER);
      if (map.getLayer(SGIS_FILL_LAYER)) map.removeLayer(SGIS_FILL_LAYER);
    };
    // Style/filter updates are applied in-place below without layer teardown.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, map, sourceSpec.sourceId, sourceSpec.sourceLayer, beforeId, attempt]);

  // Fast 0ms in-place updates for year, metric, region/area, palette, opacity
  useEffect(() => {
    if (!active || !map || !filter) return;
    if (map.getLayer(SGIS_FILL_LAYER)) {
      map.setFilter(SGIS_FILL_LAYER, filter);
      map.setPaintProperty(SGIS_FILL_LAYER, "fill-color", fillColor);
      map.setPaintProperty(SGIS_FILL_LAYER, "fill-opacity", layerOpacity);
    }
    if (map.getLayer(SGIS_LINE_LAYER)) {
      map.setFilter(SGIS_LINE_LAYER, filter);
      map.setPaintProperty(SGIS_LINE_LAYER, "line-color", lineColor);
      map.setPaintProperty(SGIS_LINE_LAYER, "line-opacity", layerOpacity);
    }
  }, [active, map, filter, fillColor, lineColor, layerOpacity]);

  // Track source readiness & errors
  useEffect(() => {
    if (!active || !map) return;
    const checkLoaded = () => {
      if (map.isSourceLoaded(sourceSpec.sourceId)) {
        setError(false);
        setTileState({ key: stateKey, ready: true });
      }
    };
    const onSourceData = (event: MapSourceDataEvent) => {
      if (event.sourceId === sourceSpec.sourceId && event.isSourceLoaded) {
        setError(false);
        setTileState({ key: stateKey, ready: true });
      }
    };
    const onError = (event: object) => {
      if ("sourceId" in event && event.sourceId === sourceSpec.sourceId) {
        setError(true);
      }
    };
    checkLoaded();
    map.on("sourcedata", onSourceData);
    map.on("error", onError);
    return () => {
      map.off("sourcedata", onSourceData);
      map.off("error", onError);
    };
  }, [active, map, sourceSpec.sourceId, stateKey]);

  const ready = active && tileState?.key === stateKey && tileState.ready;

  return {
    metric,
    selectMetric: (next: SgisMetric) => {
      setError(false);
      setMetric(next);
    },
    grid: ready ? true : null,
    active,
    zoom,
    meters,
    hasDistrict: areaCode !== null,
    minZoom,
    zoomRequired,
    selectMeters: (value: SgisGridScale) => {
      setError(false);
      if (value !== 100 || areaCode) setScaleChoice({ districtCode: areaCode, meters: value });
    },
    years,
    year,
    playbackYear,
    error,
    retry: () => {
      setError(false);
      setTileState(null);
      setAttempt((value) => value + 1);
    },
  };
}
