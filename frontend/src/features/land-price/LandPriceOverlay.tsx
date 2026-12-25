import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type {
  ExpressionSpecification,
  FilterSpecification,
  Map as LibreMap,
  MapSourceDataEvent,
} from "maplibre-gl";
import { fetchJson } from "../../lib/fetchJson";
import { ensurePmtilesProtocol, pmtilesSourceUrl } from "../../lib/pmtilesProtocol";
import { MAP_PALETTE, rgb, statClasses, type Theme } from "../../lib/theme";
import { DEFAULT_LAYER_STYLES, resolveStatRamp, type StatFillStyle } from "../../ui/layerStyles";
import { areaFillAnchor } from "../areaLayers";
import { CircleDollarSign } from "lucide-react";

import { useFillCard } from "../useFillCard";
import MapCard from "../../ui/MapCard";
import { Strip } from "../../ui/parts";
import { ClassLegend, Note, Source, StatHead, When } from "../../ui/StatParts";
import parts from "../../ui/StatParts.module.css";
import Toast from "../../ui/Toast";

const LAYER = "land-price-grid-fill";
const SOURCE_URL = "https://www.data.go.kr/data/15048121/fileData.do";
const BASE = `${import.meta.env.BASE_URL}data/land-price/202601`;
const PMTILES_PATH = "/data/land-price/202601/land-price.pmtiles";
const DETAIL_ZOOM = 12;

type Meters = 100 | 500 | 1000;
const SOURCE_BY_METERS: Record<
  Meters,
  { sourceId: string; sourceLayer: string; minzoom: number; maxzoom: number }
> = {
  1000: { sourceId: "land-price-grid-1000", sourceLayer: "grid_1000", minzoom: 5, maxzoom: 8 },
  500: { sourceId: "land-price-grid-500", sourceLayer: "grid_500", minzoom: 9, maxzoom: 11 },
  100: { sourceId: "land-price-grid-100", sourceLayer: "grid_100", minzoom: 12, maxzoom: 12 },
};
export const LAND_PRICE_SOURCES = new Set(Object.values(SOURCE_BY_METERS).map((s) => s.sourceId));

// Fixed thresholds in 만원/㎡ keep the same colour across districts and zoom levels.
const DEFAULT_BANDS = [0, 1, 5, 20, 70, 200, 400, 800];
const SEOUL_BANDS = [0, 30, 100, 250, 400, 650, 1000, 1500];
function priceScale(theme: Theme, bands: number[], style: StatFillStyle) {
  const breaks = [...bands.slice(0, -1).map(String), `${bands.at(-1)}+`, ""];
  const ramp = resolveStatRamp(MAP_PALETTE[theme], style);
  const colors = statClasses(bands.length, ramp).map(rgb);
  const fill: ExpressionSpecification = [
    "step",
    ["number", ["get", "price"]],
    colors[0],
    ...bands.slice(1).flatMap((min, i) => [min * 10000, colors[i + 1]]),
  ];
  return { colors, fill, bands, breaks };
}

type Coverage = { areas: string[]; covered?: number; total: number };
type Catalog = { reference: string; regions: Record<string, Coverage> };
type Scope = { reference: string; available: boolean; coverage?: Coverage };
let cachedCatalog: Catalog | null = null;
type Props = {
  muted: boolean;
  pointActive: boolean;
  theme: Theme;
  map: LibreMap | null;
  dock: HTMLDivElement | null;
  regionId: string;
  areaCode: string | null;
  layerStyle?: StatFillStyle;
};
const LOAD_ERROR = "공시지가를 불러오지 못했습니다.";

export default function LandPriceOverlay({
  muted,
  map,
  dock,
  regionId,
  areaCode,
  pointActive,
  theme,
  layerStyle = DEFAULT_LAYER_STYLES.landPrice,
}: Props) {
  const seoul = regionId === "seoul";
  const { colors, fill, bands, breaks } = useMemo(
    () => priceScale(theme, seoul ? SEOUL_BANDS : DEFAULT_BANDS, layerStyle),
    [theme, seoul, layerStyle],
  );
  const baseOpacity = layerStyle.opacity;
  const opacity = muted ? baseOpacity * 0.55 : baseOpacity;
  const [attempt, setAttempt] = useState(0);
  const [catalog, setCatalog] = useState<Catalog | null>(() => cachedCatalog);
  const [indexFailed, setIndexFailed] = useState(false);
  const [isDetailZoom, setIsDetailZoom] = useState(() => (map ? map.getZoom() >= DETAIL_ZOOM : false));
  const [tileStatus, setTileStatus] = useState<{ key: string; state: "shown" | "failed" } | null>(
    null,
  );

  // Load lightweight 2.9KB catalog once for reference date & coverage metadata
  useEffect(() => {
    if (catalog) return;
    const controller = new AbortController();
    fetchJson<Catalog>(`${BASE}/index.json`, {
      signal: controller.signal,
      timeout: 15000,
      error: LOAD_ERROR,
    })
      .then((data) => {
        if (!controller.signal.aborted) {
          cachedCatalog = data;
          setIndexFailed(false);
          setCatalog(data);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setIndexFailed(true);
      });
    return () => controller.abort();
  }, [catalog, attempt]);

  const scope = useMemo<Scope | null>(() => {
    if (!catalog) return null;
    const coverage = catalog.regions[regionId];
    const available = Boolean(coverage && (areaCode === null || coverage.areas.includes(areaCode)));
    return { reference: catalog.reference, available, coverage };
  }, [catalog, regionId, areaCode]);

  // Track zoom threshold (12) for 500m vs 100m grid switching
  useEffect(() => {
    if (!map) return;
    const sync = () => setIsDetailZoom(map.getZoom() >= DETAIL_ZOOM);
    sync();
    map.on("zoom", sync);
    map.on("moveend", sync);
    return () => {
      map.off("zoom", sync);
      map.off("moveend", sync);
    };
  }, [map]);

  const meters: Meters = areaCode ? (isDetailZoom ? 100 : 500) : 1000;
  const sourceSpec = SOURCE_BY_METERS[meters];
  const hasTiles = Boolean(scope?.available);
  const missing = scope !== null && !scope.available;
  const key = `${regionId}/${areaCode ?? "overview"}/${meters}/${attempt}`;
  const status = tileStatus?.key === key ? tileStatus.state : "loading";
  const loading = !missing && !indexFailed && status === "loading";
  const coverage = scope?.coverage;
  const covered = coverage?.covered ?? coverage?.areas.length ?? 0;

  const filter = useMemo<FilterSpecification>(() => {
    if (areaCode) {
      return ["any", ["==", ["get", "area"], areaCode], ["==", ["get", "parent"], areaCode]];
    }
    return ["==", ["get", "region"], regionId];
  }, [regionId, areaCode]);

  // Mount PMTiles vector sources (each with its exact native minzoom/maxzoom for clean overzooming)
  useEffect(() => {
    if (!map || !hasTiles) return;
    ensurePmtilesProtocol();
    const baseUrl = pmtilesSourceUrl(PMTILES_PATH);
    const tileUrl = `${baseUrl}/{z}/{x}/{y}`;
    const attribution = `공시지가 <a href="${SOURCE_URL}" target="_blank" rel="noreferrer">국토교통부</a>`;
    for (const spec of Object.values(SOURCE_BY_METERS)) {
      if (!map.getSource(spec.sourceId)) {
        map.addSource(spec.sourceId, {
          type: "vector",
          tiles: [tileUrl],
          minzoom: spec.minzoom,
          maxzoom: spec.maxzoom,
          attribution,
        });
      }
    }
    return () => {
      if (map.getLayer(LAYER)) map.removeLayer(LAYER);
      for (const spec of Object.values(SOURCE_BY_METERS)) {
        if (map.getSource(spec.sourceId)) map.removeSource(spec.sourceId);
      }
    };
  }, [map, hasTiles, attempt]);

  // Attach/re-attach fill layer when active resolution (`meters`) changes
  useEffect(() => {
    if (!map || !hasTiles || !map.getSource(sourceSpec.sourceId)) return;
    if (map.getLayer(LAYER)) map.removeLayer(LAYER);
    map.addLayer(
      {
        id: LAYER,
        type: "fill",
        source: sourceSpec.sourceId,
        "source-layer": sourceSpec.sourceLayer,
        filter,
        paint: { "fill-color": fill, "fill-opacity": opacity },
      },
      areaFillAnchor(map.getStyle().layers),
    );
    return () => {
      if (map.getLayer(LAYER)) map.removeLayer(LAYER);
    };
    // `filter`, `fill`, `opacity` are updated in-place by dedicated effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, hasTiles, sourceSpec.sourceId, sourceSpec.sourceLayer, attempt]);

  // Update filter & load status
  useEffect(() => {
    if (!map || !hasTiles) return;
    if (map.getLayer(LAYER)) {
      map.setFilter(LAYER, filter);
    }

    const markShown = () => {
      if (map.isSourceLoaded(sourceSpec.sourceId)) {
        setTileStatus({ key, state: "shown" });
      }
    };
    const onSourceData = (event: MapSourceDataEvent) => {
      if (event.sourceId === sourceSpec.sourceId && event.isSourceLoaded) {
        setTileStatus({ key, state: "shown" });
      }
    };
    const onError = (event: object) => {
      if ("sourceId" in event && event.sourceId === sourceSpec.sourceId) {
        setTileStatus({ key, state: "failed" });
      }
    };

    markShown();
    map.on("sourcedata", onSourceData);
    map.on("error", onError);
    return () => {
      map.off("sourcedata", onSourceData);
      map.off("error", onError);
    };
  }, [map, hasTiles, sourceSpec.sourceId, filter, key]);

  useEffect(() => {
    if (map && hasTiles && map.getLayer(LAYER)) {
      map.setPaintProperty(LAYER, "fill-color", fill);
      map.setPaintProperty(LAYER, "fill-opacity", opacity);
    }
  }, [map, hasTiles, fill, opacity]);

  const { card, close } = useFillCard(
    map,
    LAYER,
    "price",
    hasTiles && !pointActive && status === "shown",
  );
  const price = typeof card?.value === "number" ? card.value : null;
  const band = price === null ? -1 : bands.findLastIndex((min) => price >= min * 10000);
  const resolution = meters === 1000 ? "1km" : `${meters}m`;
  return (
    <>
      {card && price !== null && (
        <MapCard
          icon={CircleDollarSign}
          layer={`개별공시지가 · ${scope?.reference}`}
          title={`${resolution} 격자 · 공시지가 중앙값`}
          point={card.point}
          pinned={card.pinned}
          onClose={close}
        >
          <div className="dn-big">
            <b className="dn-num">
              {(price / 10000).toLocaleString("ko-KR", { maximumFractionDigits: 4 })}만원/㎡
            </b>
          </div>
          <Strip colors={colors} at={((band + 0.5) / colors.length) * 100} />
        </MapCard>
      )}
      {dock &&
        createPortal(
          <div className={parts.stack}>
            <StatHead
              title="공시지가"
              when={scope && <When label="" value={scope.reference} />}
              details={
                <>
                  <Note>
                    {resolution} 격자별 중앙값 · {seoul && "서울 기준 구간 · "}재생 기간과 무관
                  </Note>
                  <Source label="국토교통부 · 토지특성정보" href={SOURCE_URL} />
                </>
              }
            />
            {loading && <p role="status">공시지가를 불러오는 중…</p>}
            {missing && <Note>선택한 지역의 공시지가 격자 자료가 아직 없습니다.</Note>}
            {(indexFailed || status === "failed") && (
              <Toast
                onRetry={() => {
                  setIndexFailed(false);
                  setTileStatus(null);
                  setAttempt((value) => value + 1);
                }}
              >
                공시지가를 불러오지 못했습니다.
              </Toast>
            )}
            {!missing && hasTiles && (
              <>
                <ClassLegend
                  label="격자별 개별공시지가"
                  colors={colors}
                  breaks={breaks}
                  unit="만원/㎡"
                  activeIndex={band}
                />
                {!areaCode && coverage && covered < coverage.total && (
                  <Note>
                    선택한 시·도의 {coverage.total}개 시·군·구 중 {covered}개 자료를 표시합니다.
                  </Note>
                )}
              </>
            )}
          </div>,
          dock,
        )}
    </>
  );
}
