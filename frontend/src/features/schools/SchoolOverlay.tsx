import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { FeatureCollection, MultiPolygon, Point, Polygon } from "geojson";
import type { GeoJSONSource, Map as LibreMap } from "maplibre-gl";
import { fetchJson } from "../../lib/fetchJson";
import { formatCount, formatDate } from "../../lib/format";
import { createPolygonLocator } from "../../lib/geo";
import { MAP_PALETTE, type Theme } from "../../lib/theme";
import dockStyles from "../../ui/DockContent.module.css";
import { DataDetails, MarkerRow, Source, StatHead, When, ZoomHint } from "../../ui/StatParts";
import parts from "../../ui/StatParts.module.css";
import { Select } from "../../ui/parts";
import { useUniversityLocations } from "./useUniversityLocations";

type SchoolData = FeatureCollection<Point, { name: string; level: string }> & {
  referenceDate: string;
};

const SOURCE_ID = "schools";
const POINTS_ID = "school-points";
const LABELS_ID = "school-labels";
const MARKER_IMAGE_ID = "school-diamond";
const UNIVERSITY_MARKER_IMAGE_ID = "university-diamond";
const SOURCE_URL = "https://www.data.go.kr/data/15021148/standard.do";
const UNIVERSITY_SOURCE_URL = "https://www.data.go.kr/data/15138981/fileData.do";
const UNIVERSITY_DISCLOSURE_URL =
  "https://www.moe.go.kr/boardCnts/viewRenew.do?boardID=294&boardSeq=107515&lev=0&m=020402&s=moe";
const POINT_ZOOM = 10;
const NAME_ZOOM = 14;
const LEVELS = ["전체", "초등학교", "중학교", "고등학교", "대학"] as const;
type Level = (typeof LEVELS)[number];
const LEVEL_OPTIONS = LEVELS.map((value) => ({
  value,
  label: value === "대학" ? "대학·전문대학" : value,
}));
const EMPTY_SCHOOLS: FeatureCollection<Point> = { type: "FeatureCollection", features: [] };

function schoolMarkerImage(fill: string, outline: string, size: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 32;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.translate(16, 16);
  context.rotate(Math.PI / 4);
  context.fillStyle = fill;
  context.strokeStyle = outline;
  context.lineWidth = 2;
  context.fillRect(-size / 2, -size / 2, size, size);
  context.strokeRect(-size / 2, -size / 2, size, size);
  return context.getImageData(0, 0, canvas.width, canvas.height);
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

export default function SchoolOverlay({
  muted,
  enabled,
  dock,
  map,
  theme,
  zoom,
  boundary,
  areaName,
}: Props) {
  const [data, setData] = useState<SchoolData | null>(null);
  const [failed, setFailed] = useState(false);
  const [level, setLevel] = useState<Level>("전체");
  const showSchools = level !== "대학";
  const showUniversities = level === "전체" || level === "대학";
  const schoolLabel = level === "전체" ? "초·중·고" : level;
  const locate = useMemo(
    () => (enabled && boundary ? createPolygonLocator([boundary]) : null),
    [boundary, enabled],
  );
  const universities = useUniversityLocations(enabled, locate);
  const regionalSchools = useMemo(() => {
    if (!data || !locate) return null;
    return data.features.filter(
      ({
        geometry: {
          coordinates: [lng, lat],
        },
      }) => locate(lng, lat) >= 0,
    );
  }, [data, locate]);
  const visibleSchools = useMemo(() => {
    if (!regionalSchools || level === "대학") return null;
    return level === "전체"
      ? regionalSchools
      : regionalSchools.filter(({ properties }) => properties.level === level);
  }, [regionalSchools, level]);
  const visiblePoints = useMemo<FeatureCollection<Point>>(
    () => ({
      type: "FeatureCollection",
      features: [
        ...(visibleSchools ?? []),
        ...(showUniversities ? (universities.points ?? []) : []),
      ],
    }),
    [visibleSchools, universities.points, showUniversities],
  );
  const hasData = data !== null || universities.referenceDate !== null;

  useEffect(() => {
    if (!enabled || data || failed) return;
    const controller = new AbortController();
    fetchJson<SchoolData>("/data/schools.geojson", {
      signal: controller.signal,
      timeout: 30000,
      error: "학교 위치를 불러오지 못했습니다.",
    })
      .then((schools) => {
        if (controller.signal.aborted) return;
        if (
          schools.type !== "FeatureCollection" ||
          !Array.isArray(schools.features) ||
          !schools.features.length ||
          !schools.referenceDate
        ) {
          throw new Error("학교 위치 데이터 형식이 올바르지 않습니다.");
        }
        setData(schools);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [enabled, data, failed]);

  useEffect(() => {
    if (!map || !hasData) return;
    map.addSource(SOURCE_ID, { type: "geojson", data: EMPTY_SCHOOLS });
    const before = map.getStyle().layers.find((layer) => layer.type === "symbol")?.id;
    map.addLayer(
      {
        id: POINTS_ID,
        type: "symbol",
        source: SOURCE_ID,
        minzoom: POINT_ZOOM,
        layout: {
          visibility: "none",
          "icon-image": [
            "match",
            ["get", "kind"],
            "university",
            UNIVERSITY_MARKER_IMAGE_ID,
            MARKER_IMAGE_ID,
          ],
          "icon-size": ["interpolate", ["linear"], ["zoom"], POINT_ZOOM, 0.32, NAME_ZOOM, 0.64],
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
          ["slice", ["get", "level"], 0, 1],
          NAME_ZOOM,
          ["get", "name"],
        ],
        "text-font": ["Noto Sans Regular"],
        "text-size": 11,
        "text-anchor": "top",
        "text-offset": [0, 0.8],
      },
      paint: { "text-halo-width": 1.5 },
    });
    return () => {
      for (const id of [LABELS_ID, POINTS_ID]) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource(SOURCE_ID)) map.removeSource(SOURCE_ID);
      for (const id of [MARKER_IMAGE_ID, UNIVERSITY_MARKER_IMAGE_ID]) {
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
    for (const [id, color, size] of [
      [MARKER_IMAGE_ID, palette.accentHex, 18],
      [UNIVERSITY_MARKER_IMAGE_ID, palette.universityHex, 20],
    ] as const) {
      const marker = schoolMarkerImage(color, palette.mapLandHex, size);
      if (!marker) continue;
      if (map.hasImage(id)) map.updateImage(id, marker);
      else map.addImage(id, marker, { pixelRatio: 2 });
    }
    map.setPaintProperty(LABELS_ID, "text-color", palette.inkHex);
    map.setPaintProperty(LABELS_ID, "text-halo-color", palette.mapLandHex);
  }, [map, hasData, theme]);

  useEffect(() => {
    if (!map || !hasData) return;
    map.setPaintProperty(POINTS_ID, "icon-opacity", [
      "match",
      ["get", "kind"],
      "university",
      muted ? 0.72 : 1,
      muted ? 0.45 : 0.75,
    ]);
    map.setPaintProperty(LABELS_ID, "text-opacity", muted ? 0.55 : 1);
    for (const id of [POINTS_ID, LABELS_ID]) {
      map.setLayoutProperty(id, "visibility", enabled ? "visible" : "none");
    }
  }, [map, hasData, enabled, muted]);

  if (!enabled || !dock) return null;
  const referenceDate = formatDate(data?.referenceDate ?? null);
  return createPortal(
    <div className={parts.stack}>
      <div className={parts.ctl}>
        <Select<Level>
          label="학교급"
          prefix="학교급"
          options={LEVEL_OPTIONS}
          value={level}
          onChange={setLevel}
        />
      </div>
      {showSchools && (
        <>
          <StatHead
            title={schoolLabel}
            when={referenceDate && <When label="기준" value={referenceDate} />}
          />
          {!data && !failed && (
            <p className={dockStyles["dock-hint"]} role="status">
              학교 위치를 불러오는 중…
            </p>
          )}
          {failed && (
            <div className={dockStyles["dock-error"]} role="alert">
              학교 위치를 불러오지 못했습니다.
              <button type="button" onClick={() => setFailed(false)}>
                다시 시도
              </button>
            </div>
          )}
          {data && !visibleSchools && (
            <p className={dockStyles["dock-hint"]} role="status">
              선택 지역 경계를 불러오는 중…
            </p>
          )}
          {visibleSchools && (
            <MarkerRow
              diamond
              color={MAP_PALETTE[theme].accentHex}
              count={`${formatCount(visibleSchools.length)}곳`}
            >
              {areaName} {schoolLabel}
            </MarkerRow>
          )}
        </>
      )}
      {showUniversities && (
        <div className={parts.stack}>
          <StatHead
            title="대학·전문대학"
            when={
              universities.referenceDate && (
                <When label="좌표 기준" value={universities.referenceDate} />
              )
            }
          />
          {universities.error ? (
            <div className={dockStyles["dock-error"]} role="alert">
              {universities.error}
              <button type="button" onClick={universities.retry}>
                다시 시도
              </button>
            </div>
          ) : universities.count === undefined ? (
            <p className={dockStyles["dock-hint"]} role="status">
              {universities.referenceDate
                ? "선택 지역 경계를 불러오는 중…"
                : "대학교 위치를 불러오는 중…"}
            </p>
          ) : (
            <MarkerRow
              diamond
              color={MAP_PALETTE[theme].universityHex}
              count={`${formatCount(universities.count)}곳`}
            >
              {areaName} 대학·전문대학
            </MarkerRow>
          )}
        </div>
      )}
      {visiblePoints.features.length > 0 && zoom < NAME_ZOOM && (
        <ZoomHint onZoom={map ? () => map.easeTo({ zoom: NAME_ZOOM }) : undefined}>
          {zoom < POINT_ZOOM ? "확대하면 학교 위치가 보입니다." : "확대하면 학교 이름이 보입니다."}
        </ZoomHint>
      )}
      <DataDetails>
        <p>초·중·고는 기준일에 운영 중인 학교만 집계합니다.</p>
        <Source label="한국교육시설안전원 전국초중등학교위치표준데이터" href={SOURCE_URL} />
        <Source label="교육부 대학교 주소기반 좌표정보" href={UNIVERSITY_SOURCE_URL} />
        <Source
          label="2026년 10월 대학정보공시의 폐교·통합 반영"
          href={UNIVERSITY_DISCLOSURE_URL}
        />
      </DataDetails>
    </div>,
    dock,
  );
}
