import { useEffect, useMemo, useState } from "react";
import { Building2 } from "lucide-react";
import { createPortal } from "react-dom";
import type { FeatureCollection, Point } from "geojson";
import type {
  ExpressionSpecification,
  FilterSpecification,
  GeoJSONSource,
  Map as LibreMap,
  MapLayerMouseEvent,
} from "maplibre-gl";
import { fetchJson } from "../../lib/fetchJson";
import { formatAddress, formatCount } from "../../lib/format";
import { MAP_PALETTE, type Theme } from "../../lib/theme";
import { formatMonth, monthNumber, monthYear } from "../playback/playbackSeries";
import { hasCultureFacilityAt } from "../culture/cultureLayers";
import { hasHospitalAt } from "../hospitals/hospitalLayers";
import { hasTraditionalMarketAt } from "../markets/marketLayers";
import { hasSchoolAt } from "../schools/schoolLayers";
import { hasRidershipAt } from "../subway/ridershipLayers";
import { APARTMENT_POINTS_ID } from "./apartmentLayers";
import MapCard, { type CardPoint } from "../../ui/MapCard";
import { Source, StatHead, When } from "../../ui/StatParts";
import { LayerInlineError } from "../../ui/States";
import cardStyles from "../../ui/MapCard.module.css";
import parts from "../../ui/StatParts.module.css";
import styles from "./ApartmentOverlay.module.css";

const SOURCE_ID = "national-apartments";
const CIRCLE_LAYER_ID = APARTMENT_POINTS_ID;
const SELECTED_LAYER_ID = "national-apartments-selected";
const LABEL_LAYER_ID = "national-apartments-labels";
const LATEST_YM = 202612;

type ApartmentProps = {
  id: string;
  n: string;
  u: number;
  d: number;
  ym: number;
  dt: string;
  a: string;
  f?: number;
};

type ApartmentCollection = FeatureCollection<Point, ApartmentProps>;

const datasetCache = new Map<string, ApartmentCollection>();

const UNIT_FILTERS = [
  { value: 0, label: "전체" },
  { value: 100, label: "100+" },
  { value: 300, label: "300+" },
  { value: 1000, label: "1,000+" },
] as const;

type UnitFilter = (typeof UNIT_FILTERS)[number]["value"];

type AgeBand = { label: string; light: string; dark: string };
const AGE_BANDS: readonly AgeBand[] = [
  { label: "5년 이내", light: "#10b981", dark: "#34d399" },
  { label: "5–15년", light: "#3b82f6", dark: "#60a5fa" },
  { label: "15–30년", light: "#f59e0b", dark: "#fbbf24" },
  { label: "30년+", light: "#e11d48", dark: "#fb7185" },
];

type CardState = {
  props: ApartmentProps;
  point: CardPoint;
  pinned: boolean;
};

type Props = {
  muted: boolean;
  pointActive: boolean;
  playbackMonth: number | null;
  playbackRegionId: string;
  map: LibreMap | null;
  dock: HTMLElement | null;
  menuSlot?: HTMLElement | null;
  theme: Theme;
};

function isApartmentCollection(data: unknown): data is ApartmentCollection {
  return (
    typeof data === "object" &&
    data !== null &&
    (data as { type?: unknown }).type === "FeatureCollection" &&
    Array.isArray((data as { features?: unknown }).features)
  );
}

function formatAgeText(ym: number, refYm: number): string {
  const diffMonths =
    (Math.floor(refYm / 100) - Math.floor(ym / 100)) * 12 + ((refYm % 100) - (ym % 100));
  if (diffMonths < 12) return "준공 1년 미만";
  const years = Math.floor(diffMonths / 12);
  return `준공 ${years}년차`;
}

function ageColorFor(ym: number, refYm: number, theme: Theme): string {
  const diff = refYm - ym;
  const band =
    diff < 500
      ? AGE_BANDS[0]
      : diff < 1500
        ? AGE_BANDS[1]
        : diff < 3000
          ? AGE_BANDS[2]
          : AGE_BANDS[3];
  return theme === "dark" ? band.dark : band.light;
}

function ageColorExpression(refYm: number, theme: Theme): ExpressionSpecification {
  const c = AGE_BANDS.map((b) => (theme === "dark" ? b.dark : b.light));
  return [
    "step",
    ["-", refYm, ["get", "ym"]],
    c[0],
    500,
    c[1],
    1500,
    c[2],
    3000,
    c[3],
  ];
}

function buildFilter(refYm: number, minUnits: number): FilterSpecification {
  const clauses: ExpressionSpecification[] = [["<=", ["get", "ym"], refYm]];
  if (minUnits > 0) clauses.push([">=", ["get", "u"], minUnits]);
  if (clauses.length === 1) return clauses[0];
  return ["all", ...clauses];
}

export default function ApartmentOverlay({
  muted,
  pointActive,
  playbackMonth,
  playbackRegionId,
  map,
  dock,
  menuSlot,
  theme,
}: Props) {
  const [minUnits, setMinUnits] = useState<UnitFilter>(100);
  const [showLabel, setShowLabel] = useState(true);
  const [selection, setSelection] = useState<CardState | null>(null);
  const [attempt, setAttempt] = useState(0);

  const datasetKey =
    playbackRegionId && playbackRegionId !== "national" && playbackRegionId !== "overview"
      ? playbackRegionId
      : "overview";
  const isOverview = datasetKey === "overview";

  const cached = datasetCache.get(datasetKey) ?? null;
  const [loaded, setLoaded] = useState<{
    key: string;
    data: ApartmentCollection | null;
    error: string;
  } | null>(null);

  useEffect(() => {
    if (datasetCache.has(datasetKey)) return;
    const controller = new AbortController();
    fetchJson<unknown>(`/data/apartments/${datasetKey}.geojson`, {
      signal: controller.signal,
      error: "아파트 단지 데이터를 불러오지 못했습니다.",
    })
      .then((raw) => {
        if (controller.signal.aborted) return;
        if (!isApartmentCollection(raw)) {
          setLoaded({ key: datasetKey, data: null, error: "아파트 데이터 형식이 올바르지 않습니다." });
          return;
        }
        datasetCache.set(datasetKey, raw);
        setLoaded({ key: datasetKey, data: raw, error: "" });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setLoaded({
          key: datasetKey,
          data: null,
          error: err instanceof Error ? err.message : "아파트 단지 데이터를 불러오지 못했습니다.",
        });
      });
    return () => controller.abort();
  }, [datasetKey, attempt]);

  const data = cached ?? (loaded?.key === datasetKey ? loaded.data : null);
  const error = cached ? "" : loaded?.key === datasetKey ? loaded.error : "";

  const refYm =
    playbackMonth !== null
      ? monthYear(playbackMonth) * 100 + monthNumber(playbackMonth)
      : LATEST_YM;

  const effectiveMinUnits = isOverview ? Math.max(500, minUnits) : minUnits;

  const stats = useMemo(() => {
    if (!data) return null;
    let complexes = 0;
    let units = 0;
    for (const f of data.features) {
      const p = f.properties;
      if (p.ym > refYm) continue;
      if (p.u < effectiveMinUnits) continue;
      complexes += 1;
      units += p.u;
    }
    return { complexes, units };
  }, [data, refYm, effectiveMinUnits]);

  const card = pointActive ? null : selection;
  if (pointActive && selection?.pinned) setSelection(null);

  // Mount MapLibre source & layers once per map instance
  useEffect(() => {
    if (!map) return;
    const palette = MAP_PALETTE[theme];
    const before = map.getStyle().layers.find((l) => l.type === "symbol")?.id;

    if (!map.getSource(SOURCE_ID)) {
      map.addSource(SOURCE_ID, {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
    }
    if (!map.getLayer(CIRCLE_LAYER_ID)) {
      map.addLayer(
        {
          id: CIRCLE_LAYER_ID,
          type: "circle",
          source: SOURCE_ID,
          minzoom: 7,
          paint: {
            "circle-radius": [
              "interpolate",
              ["linear"],
              ["zoom"],
              7,
              ["step", ["get", "u"], 1.5, 300, 2, 1000, 3, 2500, 4.2],
              11,
              ["step", ["get", "u"], 2.6, 300, 4, 1000, 6, 2500, 8.2],
              14,
              ["step", ["get", "u"], 4.5, 300, 6.8, 1000, 9.8, 2500, 13],
            ],
            "circle-color": ageColorExpression(LATEST_YM, theme),
            "circle-opacity": 0.82,
            "circle-stroke-color": palette.mapLandHex,
            "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 8, 0.5, 13, 1.2],
            "circle-stroke-opacity": 0.9,
          },
        },
        before,
      );
    }
    if (!map.getLayer(SELECTED_LAYER_ID)) {
      map.addLayer(
        {
          id: SELECTED_LAYER_ID,
          type: "circle",
          source: SOURCE_ID,
          filter: ["==", ["get", "id"], ""],
          paint: {
            "circle-radius": [
              "interpolate",
              ["linear"],
              ["zoom"],
              7,
              6,
              11,
              10,
              14,
              15,
            ],
            "circle-color": "rgba(0,0,0,0)",
            "circle-stroke-color": palette.accentHex,
            "circle-stroke-width": 2.5,
          },
        },
        before,
      );
    }
    if (!map.getLayer(LABEL_LAYER_ID)) {
      map.addLayer({
        id: LABEL_LAYER_ID,
        type: "symbol",
        source: SOURCE_ID,
        minzoom: 14,
        layout: {
          "text-field": ["concat", ["get", "n"], "\n", ["to-string", ["get", "u"]], "세대"],
          "text-font": ["Noto Sans Regular"],
          "text-size": 10.5,
          "text-offset": [0, 1.2],
          "text-anchor": "top",
          "text-optional": true,
          "text-padding": 3,
        },
        paint: {
          "text-color": palette.inkHex,
          "text-halo-color": palette.mapLandHex,
          "text-halo-width": 1.6,
        },
      });
    }

    const isBlocked = (x: number, y: number) =>
      hasCultureFacilityAt(map, x, y) ||
      hasHospitalAt(map, x, y) ||
      hasTraditionalMarketAt(map, x, y) ||
      hasSchoolAt(map, x, y) ||
      hasRidershipAt(map, x, y);

    const onMove = (e: MapLayerMouseEvent) => {
      const feat = e.features?.[0];
      if (!feat?.properties || isBlocked(e.point.x, e.point.y)) {
        setSelection((prev) => (prev?.pinned ? prev : null));
        return;
      }
      map.getCanvas().style.cursor = "pointer";
      const props = feat.properties as unknown as ApartmentProps;
      setSelection((prev) =>
        prev?.pinned
          ? prev
          : { props, point: { x: e.point.x, y: e.point.y }, pinned: false },
      );
    };
    const onLeave = () => {
      map.getCanvas().style.cursor = "";
      setSelection((prev) => (prev?.pinned ? prev : null));
    };
    const onClick = (e: MapLayerMouseEvent) => {
      const feat = e.features?.[0];
      if (!feat?.properties || isBlocked(e.point.x, e.point.y)) return;
      const props = feat.properties as unknown as ApartmentProps;
      setSelection({ props, point: { x: e.point.x, y: e.point.y }, pinned: true });
    };
    const onMoveStart = () => setSelection((prev) => (prev?.pinned ? prev : null));

    map.on("mousemove", CIRCLE_LAYER_ID, onMove);
    map.on("mouseleave", CIRCLE_LAYER_ID, onLeave);
    map.on("click", CIRCLE_LAYER_ID, onClick);
    map.on("movestart", onMoveStart);

    return () => {
      map.off("mousemove", CIRCLE_LAYER_ID, onMove);
      map.off("mouseleave", CIRCLE_LAYER_ID, onLeave);
      map.off("click", CIRCLE_LAYER_ID, onClick);
      map.off("movestart", onMoveStart);
      for (const id of [LABEL_LAYER_ID, SELECTED_LAYER_ID, CIRCLE_LAYER_ID]) {
        if (map.getLayer(id)) map.removeLayer(id);
      }
      if (map.getSource(SOURCE_ID)) map.removeSource(SOURCE_ID);
    };
  }, [map, theme]);

  // Update GeoJSON data when region dataset changes
  useEffect(() => {
    if (!map) return;
    const src = map.getSource(SOURCE_ID);
    if (!src || !("setData" in src)) return;
    (src as GeoJSONSource).setData(data ?? { type: "FeatureCollection", features: [] });
  }, [map, data]);

  // Update dynamic timeslider filter, age colors, opacity, and label visibility
  useEffect(() => {
    if (!map || !map.getLayer(CIRCLE_LAYER_ID)) return;
    const filter = buildFilter(refYm, effectiveMinUnits);
    map.setFilter(CIRCLE_LAYER_ID, filter);
    map.setPaintProperty(CIRCLE_LAYER_ID, "circle-color", ageColorExpression(refYm, theme));
    map.setPaintProperty(CIRCLE_LAYER_ID, "circle-opacity", muted ? 0.36 : 0.82);
    if (map.getLayer(LABEL_LAYER_ID)) {
      map.setFilter(LABEL_LAYER_ID, filter);
      map.setLayoutProperty(LABEL_LAYER_ID, "visibility", showLabel ? "visible" : "none");
      map.setPaintProperty(LABEL_LAYER_ID, "text-opacity", muted ? 0.45 : 1);
    }
  }, [map, refYm, effectiveMinUnits, theme, muted, showLabel]);

  // Update selected highlight ring
  useEffect(() => {
    if (!map || !map.getLayer(SELECTED_LAYER_ID)) return;
    map.setFilter(SELECTED_LAYER_ID, ["==", ["get", "id"], card?.props.id ?? ""]);
  }, [map, card?.props.id]);

  const timeLabel = playbackMonth !== null ? `${formatMonth(playbackMonth)} 기준` : "2026.08 기준";

  return (
    <>
      {menuSlot &&
        createPortal(
          <>
            <div className="dn-pchips" role="group" aria-label="세대수 필터">
              {UNIT_FILTERS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={minUnits === opt.value}
                  onClick={() => setMinUnits(opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {error ? (
              <LayerInlineError message={error} onRetry={() => setAttempt((v) => v + 1)} />
            ) : (
              <p className="dn-menu-note dn-num">
                {stats
                  ? `${formatCount(stats.complexes)}개 단지 · ${formatCount(stats.units)}세대${isOverview ? " (500세대+)" : ""}`
                  : "불러오는 중…"}
              </p>
            )}
            <button
              type="button"
              className="dn-lp-subrow"
              role="switch"
              aria-checked={showLabel}
              onClick={() => setShowLabel((v) => !v)}
            >
              <span>단지명 라벨 표시</span>
              <span className="dn-switch" aria-hidden="true" />
            </button>
          </>,
          menuSlot,
        )}

      {dock &&
        createPortal(
          <div className={parts.stack}>
            <StatHead
              title="아파트 단지"
              when={
                <When
                  label={playbackMonth !== null ? "준공 기준" : "기준"}
                  value={timeLabel}
                  linked={playbackMonth !== null}
                />
              }
              details={
                <>
                  <p>원 크기는 세대수에 비례합니다.</p>
                  <p>
                    현존 공동주택(2026.08 기준)의 사용승인일 기준이며, 철거·재건축된 과거 단지는
                    포함되지 않습니다.
                  </p>
                  <Source
                    label="한국부동산원 · 브이월드 GIS건물통합정보"
                    href="https://www.data.go.kr/data/15106861/fileData.do"
                  />
                </>
              }
            />
            {error && <LayerInlineError message={error} onRetry={() => setAttempt((v) => v + 1)} />}
            <div className={`dn-cats ${styles["cat-circles"]}`} aria-label="단지 연식 범례">
              {AGE_BANDS.map((band) => (
                <span key={band.label}>
                  <i
                    style={{ backgroundColor: theme === "dark" ? band.dark : band.light }}
                    aria-hidden="true"
                  />
                  {band.label}
                </span>
              ))}
            </div>
          </div>,
          dock,
        )}

      {card && (
        <MapCard
          icon={Building2}
          swatch={ageColorFor(card.props.ym, refYm, theme)}
          swatchShape="circle"
          layer={`아파트 단지 · ${formatAgeText(card.props.ym, refYm)}`}
          title={card.props.n}
          point={card.point}
          pinned={card.pinned}
          onClose={() => setSelection(null)}
        >
          <div className={parts.stack}>
            {card.props.a && (
              <p className={cardStyles.address}>{formatAddress(card.props.a)}</p>
            )}
            <hr />
            <div className="dn-big">
              <b className="dn-num">{formatCount(card.props.u)}세대</b>
              <small>총 세대수</small>
            </div>
            <dl className="dn-kv dn-num">
              {card.props.d > 0 && (
                <>
                  <dt>동수</dt>
                  <dd>{formatCount(card.props.d)}개동</dd>
                </>
              )}
              {card.props.f != null && card.props.f > 0 && (
                <>
                  <dt>최고층</dt>
                  <dd>{card.props.f}층</dd>
                </>
              )}
              <dt>사용승인일</dt>
              <dd>{card.props.dt.replace(/-/g, ".")}</dd>
            </dl>
          </div>
        </MapCard>
      )}
    </>
  );
}
