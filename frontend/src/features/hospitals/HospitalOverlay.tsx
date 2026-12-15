import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Feature, FeatureCollection, MultiPolygon, Point, Polygon } from "geojson";
import { Hospital } from "lucide-react";
import type { GeoJSONSource, Map as LibreMap, MapLayerMouseEvent } from "maplibre-gl";
import { fetchJson } from "../../lib/fetchJson";
import { formatAddress, formatCount, formatDate } from "../../lib/format";
import { createPolygonLocator } from "../../lib/geo";
import { MAP_PALETTE, type Theme } from "../../lib/theme";
import dockStyles from "../../ui/DockContent.module.css";
import MapCard, { type CardPoint } from "../../ui/MapCard";
import cardStyles from "../../ui/MapCard.module.css";
import { DataDetails, MarkerRow, Note, Source, StatHead, When, ZoomHint } from "../../ui/StatParts";
import parts from "../../ui/StatParts.module.css";
import { Select } from "../../ui/parts";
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
const SOURCE_URL = "https://www.data.go.kr/data/15051059/fileData.do";
const POINT_ZOOM = 9;
const NAME_ZOOM = 13;
const GRADES = ["전체", "상급종합", "종합병원"] as const;
type GradeFilter = (typeof GRADES)[number];
const GRADE_OPTIONS = GRADES.map((value) => ({
  value,
  label: value === "상급종합" ? "상급종합병원" : value,
}));
const EMPTY_HOSPITALS: FeatureCollection<Point> = { type: "FeatureCollection", features: [] };

function hospitalMarkerImage(fill: string, outline: string, radius: number, crossArm: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 36;
  const context = canvas.getContext("2d");
  if (!context) return null;
  const center = 18;
  context.beginPath();
  context.arc(center, center, radius, 0, Math.PI * 2);
  context.fillStyle = fill;
  context.fill();
  context.lineWidth = 2.2;
  context.strokeStyle = outline;
  context.stroke();

  const thickness = Math.max(3, Math.round(crossArm * 0.56));
  context.fillStyle = "#ffffff";
  context.fillRect(center - thickness / 2, center - crossArm, thickness, crossArm * 2);
  context.fillRect(center - crossArm, center - thickness / 2, crossArm * 2, thickness);
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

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
  dock: HTMLElement | null;
  map: LibreMap | null;
  theme: Theme;
  zoom: number;
  boundary?: Polygon | MultiPolygon;
  areaName: string;
};

export default function HospitalOverlay({
  muted,
  enabled,
  dock,
  map,
  theme,
  zoom,
  boundary,
  areaName,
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
        "text-anchor": "top",
        "text-offset": [0, 0.9],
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
    for (const [id, color, radius, arm] of [
      [GENERAL_MARKER_ID, palette.hospitalHex, 12, 6.2],
      [TERTIARY_MARKER_ID, palette.tertiaryHospitalHex, 14, 7.4],
    ] as const) {
      const marker = hospitalMarkerImage(color, palette.mapLandHex, radius, arm);
      if (!marker) continue;
      if (map.hasImage(id)) map.updateImage(id, marker);
      else map.addImage(id, marker, { pixelRatio: 2 });
    }
    map.setPaintProperty(LABELS_ID, "text-color", palette.inkHex);
    map.setPaintProperty(LABELS_ID, "text-halo-color", palette.mapLandHex);
  }, [map, hasData, theme]);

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
    for (const id of [HOSPITAL_POINTS_ID, LABELS_ID]) {
      map.setLayoutProperty(id, "visibility", enabled ? "visible" : "none");
    }
  }, [map, hasData, enabled, muted, selection]);

  if (!enabled) return null;

  const referenceMonth = formatReferenceMonth(data?.referenceDate ?? null);
  const first = selection?.items[0];
  const tertiaryCount = (regionalHospitals ?? []).filter(
    ({ properties }) => properties.grade === "상급종합",
  ).length;
  const generalCount = (regionalHospitals ?? []).length - tertiaryCount;
  const showTertiaryRow = grade === "전체" || grade === "상급종합";
  const showGeneralRow = grade === "전체" || grade === "종합병원";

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
          swatch={
            first.grade === "상급종합"
              ? MAP_PALETTE[theme].tertiaryHospitalHex
              : MAP_PALETTE[theme].hospitalHex
          }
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
      {dock &&
        createPortal(
          <div className={parts.stack}>
            <StatHead
              title="종합병원"
              when={referenceMonth && <When label="기준" value={referenceMonth} />}
            />
            <div className={parts.ctl}>
              <Select<GradeFilter>
                label="병원 종별"
                prefix="종별"
                options={GRADE_OPTIONS}
                value={grade}
                onChange={(next) => {
                  setSelection(null);
                  setGrade(next);
                }}
              />
            </div>
            {!data && !failed && (
              <p className={dockStyles["dock-hint"]} role="status">
                종합병원 위치를 불러오는 중…
              </p>
            )}
            {failed && (
              <div className={dockStyles["dock-error"]} role="alert">
                종합병원 위치를 불러오지 못했습니다.
                <button type="button" onClick={() => setFailed(false)}>
                  다시 시도
                </button>
              </div>
            )}
            {data && !visibleHospitals && (
              <p className={dockStyles["dock-hint"]} role="status">
                선택 지역 경계를 불러오는 중…
              </p>
            )}
            {visibleHospitals && (
              <div className={parts.stack}>
                {showTertiaryRow && (
                  <MarkerRow
                    color={MAP_PALETTE[theme].tertiaryHospitalHex}
                    count={`${formatCount(tertiaryCount)}곳`}
                  >
                    {areaName} 상급종합병원
                  </MarkerRow>
                )}
                {showGeneralRow && (
                  <MarkerRow
                    color={MAP_PALETTE[theme].hospitalHex}
                    count={`${formatCount(generalCount)}곳`}
                  >
                    {areaName} 종합병원
                  </MarkerRow>
                )}
              </div>
            )}
            {visibleHospitals && visibleHospitals.length === 0 && (
              <Note>선택한 지역에 해당 병원이 없습니다.</Note>
            )}
            {visiblePoints.features.length > 0 &&
              (zoom < NAME_ZOOM ? (
                <ZoomHint onZoom={map ? () => map.easeTo({ zoom: NAME_ZOOM }) : undefined}>
                  {zoom < POINT_ZOOM
                    ? "확대하면 종합병원 위치가 보입니다."
                    : "확대하면 병원 이름이 보입니다."}
                </ZoomHint>
              ) : (
                <Note>지도에서 병원을 가리키거나 누르면 상세 정보가 열립니다.</Note>
              ))}
            <DataDetails>
              <p>
                건강보험심사평가원 요양기관 기준 전국 상급종합병원과 종합병원 384곳을 표시합니다.
                입원 병상 수는 일반입원실·중환자실·정신과·격리·무균치료실 합계이며 응급실 병상은
                별도 표기합니다.
              </p>
              <Source
                label="건강보험심사평가원 전국 병의원 및 약국 현황 (공공누리 제1유형)"
                href={SOURCE_URL}
              />
            </DataDetails>
          </div>,
          dock,
        )}
    </>
  );
}
