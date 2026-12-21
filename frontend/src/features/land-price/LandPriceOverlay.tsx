import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { FeatureCollection, Polygon } from "geojson";
import type { ExpressionSpecification, GeoJSONSource, Map as LibreMap } from "maplibre-gl";
import { fetchJson } from "../../lib/fetchJson";
import { isFeatureCollection } from "../../lib/geo";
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

const SOURCE = "land-price-grid";
const LAYER = "land-price-grid-fill";
const SOURCE_URL = "https://www.data.go.kr/data/15048121/fileData.do";
const BASE = `${import.meta.env.BASE_URL}data/land-price/202601`;
const DETAIL_ZOOM = 12;
const CACHE_LIMIT = 64;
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

type PriceGrid = FeatureCollection<Polygon, { price: number }>;
type Bounds = [west: number, south: number, east: number, north: number];
type Tile = [id: string, ...bounds: Bounds];
type Meters = 100 | 500 | 1000;
type TileIndex = Partial<Record<Meters, Tile[]>>;
type Coverage = { areas: string[]; covered?: number; total: number };
type Catalog = { reference: string; regions: Record<string, Coverage> };
type Scope = { reference: string; tiles: TileIndex | null; coverage?: Coverage };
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
const EMPTY_GRID: PriceGrid = { type: "FeatureCollection", features: [] };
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
  const baseOpacity = seoul
    ? Math.min(1, layerStyle.opacity * 0.64)
    : layerStyle.opacity;
  const opacity = muted ? baseOpacity * 0.55 : baseOpacity;
  const [attempt, setAttempt] = useState(0);
  const [scope, setScope] = useState<Scope | null>(null);
  const [indexFailed, setIndexFailed] = useState(false);
  const [viewport, setViewport] = useState<{ bounds: Bounds; zoom: number } | null>(null);
  const [loaded, setLoaded] = useState<{ key: string; meters: Meters; grid: PriceGrid } | null>(
    null,
  );
  const [failed, setFailed] = useState<string | null>(null);
  const cache = useRef(new Map<string, PriceGrid>());
  const directory = `${BASE}/${encodeURIComponent(regionId)}/${encodeURIComponent(areaCode ?? "overview")}`;
  const meters = areaCode ? (viewport && viewport.zoom >= DETAIL_ZOOM ? 100 : 500) : 1000;
  const bounds = viewport?.bounds;
  const visible =
    bounds &&
    scope?.tiles?.[meters]
      ?.filter(
        ([, left, bottom, right, top]) =>
          left <= bounds[2] && right >= bounds[0] && bottom <= bounds[3] && top >= bounds[1],
      )
      .map(([id]) => id)
      .join(",");
  const key = `${meters}/${visible ?? ""}`;
  const grid = loaded?.meters === meters ? loaded.grid : EMPTY_GRID;
  const hasTiles = scope?.tiles != null;
  const missing = scope !== null && scope.tiles === null;
  const loading = !missing && !indexFailed && failed !== key && loaded?.key !== key;
  const coverage = scope?.coverage;
  const covered = coverage?.covered ?? coverage?.areas.length ?? 0;

  useEffect(() => {
    if (scope) return;
    const controller = new AbortController();
    const options = { signal: controller.signal, timeout: 15000, error: LOAD_ERROR };
    async function loadIndex() {
      try {
        const catalog = await fetchJson<Catalog>(`${BASE}/index.json`, options);
        const coverage = catalog.regions[regionId];
        const available = coverage && (areaCode === null || coverage.areas.includes(areaCode));
        const tiles = available
          ? await fetchJson<TileIndex>(`${directory}/index.json`, options)
          : null;
        if (!controller.signal.aborted) setScope({ reference: catalog.reference, tiles, coverage });
      } catch {
        if (!controller.signal.aborted) setIndexFailed(true);
      }
    }
    void loadIndex();
    return () => controller.abort();
  }, [scope, attempt, regionId, areaCode, directory]);

  useEffect(() => {
    if (!map) return;
    const update = () => {
      const bounds = map.getBounds();
      setViewport({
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
  }, [map]);

  useEffect(() => {
    if (visible === undefined || loaded?.key === key) return;
    const controller = new AbortController();
    const entries = cache.current;

    async function loadTiles() {
      try {
        const ids = visible ? visible.split(",") : [];
        const tiles = await Promise.all(
          ids.map(async (id) => {
            const tile =
              entries.get(id) ??
              (await fetchJson<PriceGrid>(`${directory}/${id}.geojson.gz`, {
                signal: controller.signal,
                timeout: 15000,
                gzip: true,
                error: LOAD_ERROR,
              }));
            if (
              !isFeatureCollection(
                tile,
                ["Polygon"],
                (p) => !!p && Number.isFinite(p.price) && p.price > 0,
              )
            ) {
              throw new Error("공시지가 격자 형식이 올바르지 않습니다.");
            }
            return tile;
          }),
        );
        if (controller.signal.aborted) return;
        ids.forEach((id, index) => {
          entries.delete(id);
          entries.set(id, tiles[index]);
        });
        for (const id of entries.keys()) {
          if (entries.size <= CACHE_LIMIT) break;
          entries.delete(id);
        }
        setFailed(null);
        setLoaded({
          key,
          meters,
          grid: { type: "FeatureCollection", features: tiles.flatMap((tile) => tile.features) },
        });
      } catch {
        if (!controller.signal.aborted) setFailed(key);
      }
    }
    void loadTiles();
    return () => controller.abort();
  }, [attempt, directory, key, loaded?.key, meters, visible]);

  useEffect(() => {
    if (!map || !hasTiles) return;
    map.addSource(SOURCE, {
      type: "geojson",
      data: EMPTY_GRID,
      attribution: `공시지가 <a href="${SOURCE_URL}" target="_blank" rel="noreferrer">국토교통부</a>`,
    });
    map.addLayer(
      {
        id: LAYER,
        type: "fill",
        source: SOURCE,
        paint: { "fill-opacity": 0 },
      },
      areaFillAnchor(map.getStyle().layers),
    );
    return () => {
      if (map.getLayer(LAYER)) map.removeLayer(LAYER);
      if (map.getSource(SOURCE)) map.removeSource(SOURCE);
    };
  }, [map, hasTiles]);

  useEffect(() => {
    if (map && hasTiles) {
      map.setPaintProperty(LAYER, "fill-color", fill);
      map.setPaintProperty(LAYER, "fill-opacity", opacity);
    }
  }, [map, hasTiles, fill, opacity]);

  useEffect(() => {
    if (hasTiles) (map?.getSource(SOURCE) as GeoJSONSource | undefined)?.setData(grid);
  }, [map, grid, hasTiles]);

  const { card, close } = useFillCard(
    map,
    LAYER,
    "price",
    hasTiles && !pointActive && grid.features.length > 0,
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
            {(indexFailed || failed === key) && (
              <Toast
                onRetry={() => {
                  setIndexFailed(false);
                  setFailed(null);
                  setAttempt((value) => value + 1);
                }}
              >
                공시지가를 불러오지 못했습니다.
              </Toast>
            )}
            {!missing && scope?.tiles && (
              <>
                <ClassLegend
                  label="격자별 개별공시지가"
                  colors={colors}
                  breaks={breaks}
                  unit="만원/㎡"
                  activeIndex={band}
                />
                {loaded?.key === key && grid.features.length === 0 && (
                  <Note>현재 지도 범위에 표시할 격자가 없습니다.</Note>
                )}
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
