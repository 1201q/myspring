import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Feature, FeatureCollection, MultiPolygon, Point, Polygon } from "geojson";
import { Hospital } from "lucide-react";
import type { GeoJSONSource, Map as LibreMap, MapLayerMouseEvent } from "maplibre-gl";
import { fetchJson } from "../../lib/fetchJson";
import { formatAddress, formatCount, formatDate } from "../../lib/format";
import { createPolygonLocator } from "../../lib/geo";
import { MAP_PALETTE, type Theme } from "../../lib/theme";
import {
  DEFAULT_LAYER_STYLES,
  POI_LABEL_OFFSET,
  POI_SIZE_SCALE,
  type PoiStyle,
} from "../../ui/layerStyles";
import { createPoiMarkerImage } from "../../ui/poiCanvas";
import MapCard, { type CardPoint } from "../../ui/MapCard";
import { LayerInlineError } from "../../ui/States";
import cardStyles from "../../ui/MapCard.module.css";
import parts from "../../ui/StatParts.module.css";
import { hasCultureFacilityAt } from "../culture/cultureLayers";
import { HOSPITAL_POINTS_ID } from "./hospitalLayers";

type HospitalProperties = {
  name: string;
  grade: "상급종합" | "종합병원";
  establishment?: string;
  address?: string;
  opened?: string;
  beds?: number;
  erBeds?: number;
  doctors?: number;
  specialists?: number;
  homepage?: string;
};

type HospitalData = FeatureCollection<Point, HospitalProperties> & {
  referenceDate: string;
};

type Selection = {
  point: CardPoint;
  items: HospitalProperties[];
  pinned: boolean;
};

const SOURCE_ID = "general-hospitals";
const LABELS_ID = "general-hospital-labels";
const GENERAL_MARKER_ID = "general-hospital-cross";
const TERTIARY_MARKER_ID = "tertiary-hospital-cross";
const POINT_ZOOM = 9;
const NAME_ZOOM = 13;
const GRADES = ["전체", "상급종합", "종합병원"] as const;
type GradeFilter = (typeof GRADES)[number];
const EMPTY_HOSPITALS: FeatureCollection<Point> = { type: "FeatureCollection", features: [] };

function formatHomepageHost(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  }
}

function formatReferenceMonth(value: string | null) {
  if (!value) return null;
  const match = value.match(/^(\d{4})-(\d{2})$/);
  if (match) return `${match[1]}.${match[2]}`;
  return formatDate(value);
}

type Props = {
  muted: boolean;
  enabled: boolean;
  menuSlot?: HTMLElement | null;
  map: LibreMap | null;
  theme: Theme;
  boundary?: Polygon | MultiPolygon;
  areaName: string;
  poiStyle?: PoiStyle;
};

export default function HospitalOverlay({
  muted,
  enabled,
  menuSlot,
  map,
  theme,
  boundary,
  areaName,
  poiStyle = DEFAULT_LAYER_STYLES.hospitals,
}: Props) {
  const [data, setData] = useState<HospitalData | null>(null);
  const [failed, setFailed] = useState(false);
  const [grade, setGrade] = useState<GradeFilter>("전체");
  const [selection, setSelection] = useState<Selection | null>(null);

  const locate = useMemo(
    () => (enabled && boundary ? createPolygonLocator([boundary]) : null),
    [boundary, enabled],
  );

  const regionalHospitals = useMemo(() => {
    if (!data || !locate) return null;
    return data.features.filter(
      ({
        geometry: {
          coordinates: [lng, lat],
        },
      }) => locate(lng, lat) >= 0,
    );
  }, [data, locate]);

  const visibleHospitals = useMemo(() => {
    if (!regionalHospitals) return null;
    return grade === "전체"
      ? regionalHospitals
      : regionalHospitals.filter(({ properties }) => properties.grade === grade);
  }, [regionalHospitals, grade]);

  const { visiblePoints, cardLookup } = useMemo(() => {
    const lookup = new Map<string, HospitalProperties>();
    const features: Feature<Point>[] = (visibleHospitals ?? []).map((feature, index) => {
      const cardKey = `hospital:${feature.id ?? index}`;
      lookup.set(cardKey, feature.properties);
      return {
        ...feature,
        properties: { ...feature.properties, cardKey },
      };
    });
    return {
      visiblePoints: { type: "FeatureCollection" as const, features },
      cardLookup: lookup,
    };
  }, [visibleHospitals]);

  const cardLookupRef = useRef(cardLookup);
  useEffect(() => {
    cardLookupRef.current = cardLookup;
  }, [cardLookup]);

  const hasData = data !== null;

  useEffect(() => {
    if (!enabled || data || failed) return;
    const controller = new AbortController();
    fetchJson<HospitalData>("/data/hospitals.geojson", {
      signal: controller.signal,
      timeout: 30000,
      error: "종합병원 위치를 불러오지 못했습니다.",
    })
      .then((snapshot) => {
        if (controller.signal.aborted) return;
        if (
          snapshot.type !== "FeatureCollection" ||
          !Array.isArray(snapshot.features) ||
          !snapshot.features.length ||
          !snapshot.referenceDate
        ) {
          throw new Error("종합병원 데이터 형식이 올바르지 않습니다.");
        }
        setData(snapshot);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [enabled, data, failed]);

  useEffect(() => {
    if (!map || !hasData) return;
    map.addSource(SOURCE_ID, { type: "geojson", data: EMPTY_HOSPITALS });
    const before = map.getStyle().layers.find((layer) => layer.type === "symbol")?.id;
    map.addLayer(
      {
        id: HOSPITAL_POINTS_ID,
        type: "symbol",
        source: SOURCE_ID,
        minzoom: POINT_ZOOM,
        layout: {
          visibility: "none",
          "icon-image": [
            "match",
            ["get", "grade"],
            "상급종합",
            TERTIARY_MARKER_ID,
            GENERAL_MARKER_ID,
          ],
          "icon-size": [
            "interpolate",
            ["linear"],
            ["zoom"],
            POINT_ZOOM,
            ["match", ["get", "grade"], "상급종합", 0.54, 0.42],
            NAME_ZOOM,
            ["match", ["get", "grade"], "상급종합", 0.88, 0.72],
          ],
          "icon-allow-overlap": true,
          "icon-ignore-placement": true,
        },
      },
      before,
    );
    map.addLayer({
      id: LABELS_ID,
      type: "symbol",
      source: SOURCE_ID,
      minzoom: 12,
      layout: {
        visibility: "none",
        "text-field": [
          "step",
          ["zoom"],
          ["case", ["==", ["get", "grade"], "상급종합"], ["get", "name"], ""],
          NAME_ZOOM,
          ["get", "name"],
        ],
        "text-font": ["Noto Sans Regular"],
        "text-size": 11,
        "text-max-width": 8,
        "text-padding": 4,
        "text-anchor": "top",
        "text-offset": [0, 0.95],
      },
      paint: { "text-halo-width": 1.5 },
    });

    const close = () => setSelection(null);
    const leave = () => {
      map.getCanvas().style.cursor = "";
      setSelection((current) => (current?.pinned ? current : null));
    };
    const show = (event: MapLayerMouseEvent) => {
      const { x, y } = event.point;
      const pinned = event.type === "click";
      if (map.isMoving() || hasCultureFacilityAt(map, x, y)) {
        if (!pinned) leave();
        return;
      }
      const seen = new Set<string>();
      const items: HospitalProperties[] = [];
      for (const feature of event.features ?? []) {
        const key =
          typeof feature.properties?.cardKey === "string" ? feature.properties.cardKey : "";
        if (!key || seen.has(key)) continue;
        seen.add(key);
        const found = cardLookupRef.current.get(key);
        if (found) items.push(found);
      }
      if (!items.length) {
        if (!pinned) leave();
        return;
      }
      map.getCanvas().style.cursor = "pointer";
      setSelection((current) =>
        current?.pinned && !pinned ? current : { point: { x, y }, items, pinned },
      );
    };

    map.on("mousemove", HOSPITAL_POINTS_ID, show);
    map.on("mouseleave", HOSPITAL_POINTS_ID, leave);
    map.on("click", HOSPITAL_POINTS_ID, show);
    map.on("movestart", close);
    return () => {
      close();
      map.getCanvas().style.cursor = "";
      map.off("mousemove", HOSPITAL_POINTS_ID, show);
      map.off("mouseleave", HOSPITAL_POINTS_ID, leave);
      map.off("click", HOSPITAL_POINTS_ID, show);
      map.off("movestart", close);
      for (const id of [LABELS_ID, HOSPITAL_POINTS_ID]) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource(SOURCE_ID)) map.removeSource(SOURCE_ID);
      for (const id of [GENERAL_MARKER_ID, TERTIARY_MARKER_ID]) {
        if (map.hasImage(id)) map.removeImage(id);
      }
    };
  }, [map, hasData]);

  useEffect(() => {
    map?.getSource<GeoJSONSource>(SOURCE_ID)?.setData(visiblePoints);
  }, [map, visiblePoints]);

  useEffect(() => {
    if (!map || !hasData) return;
    const palette = MAP_PALETTE[theme];
    const fill = palette.mark[poiStyle.color] ?? palette.hospitalHex;
    const showCross = poiStyle.shape === "square" || poiStyle.shape === "rounded";
    for (const [id, size] of [
      [GENERAL_MARKER_ID, 22],
      [TERTIARY_MARKER_ID, 26],
    ] as const) {
      const marker = createPoiMarkerImage(poiStyle.shape, fill, palette.mapLandHex, {
        size,
        innerCross: showCross,
      });
      if (!marker) continue;
      if (map.hasImage(id)) map.updateImage(id, marker);
      else map.addImage(id, marker, { pixelRatio: 2 });
    }
    const scale = POI_SIZE_SCALE[poiStyle.size];
    if (map.getLayer(HOSPITAL_POINTS_ID)) {
      map.setLayoutProperty(HOSPITAL_POINTS_ID, "icon-size", [
        "interpolate",
        ["linear"],
        ["zoom"],
        POINT_ZOOM,
        ["match", ["get", "grade"], "상급종합", 0.54 * scale, 0.42 * scale],
        NAME_ZOOM,
        ["match", ["get", "grade"], "상급종합", 0.88 * scale, 0.72 * scale],
      ]);
    }
    if (map.getLayer(LABELS_ID)) {
      map.setLayoutProperty(LABELS_ID, "text-offset", [0, POI_LABEL_OFFSET[poiStyle.size]]);
      map.setPaintProperty(LABELS_ID, "text-color", palette.inkMutedHex);
      map.setPaintProperty(LABELS_ID, "text-halo-color", palette.mapLandHex);
    }
  }, [map, hasData, theme, poiStyle]);

  useEffect(() => {
    if (!map || !hasData) return;
    const dim = muted && !selection;
    map.setPaintProperty(HOSPITAL_POINTS_ID, "icon-opacity", [
      "match",
      ["get", "grade"],
      "상급종합",
      dim ? 0.78 : 1,
      dim ? 0.5 : 0.88,
    ]);
    map.setPaintProperty(LABELS_ID, "text-opacity", dim ? 0.55 : 1);
    map.setLayoutProperty(HOSPITAL_POINTS_ID, "visibility", enabled ? "visible" : "none");
    map.setLayoutProperty(
      LABELS_ID,
      "visibility",
      enabled && poiStyle.showLabel ? "visible" : "none",
    );
  }, [map, hasData, enabled, muted, selection, poiStyle.showLabel]);

  if (!enabled) return null;

  const referenceMonth = formatReferenceMonth(data?.referenceDate ?? null);
  const first = selection?.items[0];

  return (
    <>
      {first && selection && (
        <MapCard
          icon={Hospital}
          layer={`${first.grade === "상급종합" ? "상급종합병원" : "종합병원"}${referenceMonth ? ` · ${referenceMonth}` : ""}`}
          title={first.name}
          sub={[first.grade === "상급종합" ? "상급종합병원" : "종합병원", first.establishment]
            .filter(Boolean)
            .join(" · ")}
          swatch={MAP_PALETTE[theme].mark[poiStyle.color] ?? MAP_PALETTE[theme].hospitalHex}
          swatchShape={poiStyle.shape}
          point={selection.point}
          pinned={selection.pinned}
          onClose={selection.pinned ? () => setSelection(null) : undefined}
        >
          {selection.items.map((item, i) => {
            const opened = formatDate(item.opened ?? null);
            const hasDetails =
              item.beds != null ||
              item.erBeds != null ||
              item.doctors != null ||
              opened != null ||
              Boolean(item.homepage);
            return (
              <div key={i} className={parts.stack}>
                {i > 0 && (
                  <>
                    <hr />
                    <h3 className={cardStyles.title}>
                      {item.name}
                      <small>
                        {[
                          item.grade === "상급종합" ? "상급종합병원" : "종합병원",
                          item.establishment,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                    </h3>
                  </>
                )}
                {item.address && (
                  <p className={cardStyles.address}>{formatAddress(item.address)}</p>
                )}
                {hasDetails && <hr />}
                {item.beds != null && (
                  <div className="dn-big">
                    <b className="dn-num">{formatCount(item.beds)}병상</b>
                    <small>입원 병상</small>
                  </div>
                )}
                {(item.erBeds != null ||
                  item.doctors != null ||
                  opened != null ||
                  item.homepage) && (
                  <dl className="dn-kv dn-num">
                    {item.erBeds != null && (
                      <>
                        <dt>응급실</dt>
                        <dd>{formatCount(item.erBeds)}병상</dd>
                      </>
                    )}
                    {item.doctors != null && (
                      <>
                        <dt>의사 수</dt>
                        <dd>
                          {formatCount(item.doctors)}명
                          {item.specialists != null && item.specialists > 0
                            ? ` (전문의 ${formatCount(item.specialists)}명)`
                            : ""}
                        </dd>
                      </>
                    )}
                    {opened && (
                      <>
                        <dt>개설일</dt>
                        <dd>{opened}</dd>
                      </>
                    )}
                    {item.homepage && (
                      <>
                        <dt>홈페이지</dt>
                        <dd>
                          {selection.pinned ? (
                            <a href={item.homepage} target="_blank" rel="noopener noreferrer">
                              {formatHomepageHost(item.homepage)}
                            </a>
                          ) : (
                            formatHomepageHost(item.homepage)
                          )}
                        </dd>
                      </>
                    )}
                  </dl>
                )}
              </div>
            );
          })}
        </MapCard>
      )}
      {menuSlot &&
        createPortal(
          <>
            <span className="lb">종별</span>
            <div className="dn-pchips" role="group" aria-label="병원 종별">
              {GRADES.map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={grade === value}
                  onClick={() => {
                    setSelection(null);
                    setGrade(value);
                  }}
                >
                  {value === "상급종합" ? "상급종합" : value}
                </button>
              ))}
            </div>
            {failed ? (
              <LayerInlineError
                message="병원 자료를 불러오지 못했습니다."
                onRetry={() => setFailed(false)}
              />
            ) : (
              <p className="dn-menu-note dn-num">
                {areaName} ·{" "}
                {visibleHospitals ? `${formatCount(visibleHospitals.length)}곳` : "불러오는 중…"}
              </p>
            )}
          </>,
          menuSlot,
        )}
    </>
  );
}
