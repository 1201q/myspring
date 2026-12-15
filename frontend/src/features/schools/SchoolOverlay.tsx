import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Feature, FeatureCollection, MultiPolygon, Point, Polygon } from "geojson";
import { GraduationCap } from "lucide-react";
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
import { hasHospitalAt } from "../hospitals/hospitalLayers";
import { hasTraditionalMarketAt } from "../markets/marketLayers";
import { SCHOOL_POINTS_ID } from "./schoolLayers";
import {
  formatUniversityName,
  useUniversityLocations,
  type UniversityEntry,
} from "./useUniversityLocations";

type K12Properties = {
  name: string;
  level: string;
  foundation?: string;
  branch?: string;
  address?: string;
  founded?: string;
  highSchoolType?: string;
  students?: number;
  classes?: number;
  teachers?: number;
};

type SchoolData = FeatureCollection<Point, K12Properties> & {
  referenceDate: string;
  statsYear?: number;
};

type SchoolCardItem =
  ({ kind: "school" } & K12Properties) | ({ kind: "university" } & UniversityEntry);

type Selection = {
  point: CardPoint;
  items: SchoolCardItem[];
  pinned: boolean;
};

const SOURCE_ID = "schools";
const LABELS_ID = "school-labels";
const MARKER_IMAGE_ID = "school-diamond";
const UNIVERSITY_MARKER_IMAGE_ID = "university-diamond";
const SOURCE_URL = "https://www.data.go.kr/data/15021148/standard.do";
const SCHOOLINFO_URL = "https://www.schoolinfo.go.kr/ng/go/pnnggo_a01_l2.do";
const UNIVERSITY_SOURCE_URL = "https://www.data.go.kr/data/15138981/fileData.do";
const ACADEMYINFO_URL = "https://www.academyinfo.go.kr/main/main0830/main0830.do";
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

function schoolTitle(item: SchoolCardItem) {
  return item.kind === "university" ? formatUniversityName(item) : item.name;
}

function schoolSubtitle(item: SchoolCardItem) {
  if (item.kind === "university") {
    return [item.foundation, item.level, item.campus === "분교" ? "분교" : undefined]
      .filter(Boolean)
      .join(" · ");
  }
  return [item.foundation, item.highSchoolType || item.level, item.branch]
    .filter(Boolean)
    .join(" · ");
}

function formatRatio(numerator: number, denominator: number) {
  return (numerator / denominator).toLocaleString("ko-KR", { maximumFractionDigits: 1 });
}

function formatHomepageHost(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  }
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
  const [selection, setSelection] = useState<Selection | null>(null);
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

  const { visiblePoints, cardLookup } = useMemo(() => {
    const lookup = new Map<string, SchoolCardItem[]>();
    const schoolFeatures: Feature<Point>[] = (visibleSchools ?? []).map((feature, index) => {
      const cardKey = `school:${feature.id ?? index}`;
      lookup.set(cardKey, [{ kind: "school", ...feature.properties }]);
      return {
        ...feature,
        properties: { ...feature.properties, cardKey },
      };
    });
    const univFeatures = showUniversities ? (universities.points ?? []) : [];
    if (showUniversities && universities.byKey) {
      for (const [key, schools] of universities.byKey) {
        lookup.set(
          key,
          schools.map((school) => ({ kind: "university", ...school })),
        );
      }
    }
    return {
      visiblePoints: {
        type: "FeatureCollection" as const,
        features: [...schoolFeatures, ...univFeatures],
      },
      cardLookup: lookup,
    };
  }, [visibleSchools, universities.points, universities.byKey, showUniversities]);

  const cardLookupRef = useRef(cardLookup);
  useEffect(() => {
    cardLookupRef.current = cardLookup;
  }, [cardLookup]);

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
        id: SCHOOL_POINTS_ID,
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

    const close = () => setSelection(null);
    const leave = () => {
      map.getCanvas().style.cursor = "";
      setSelection((current) => (current?.pinned ? current : null));
    };
    const show = (event: MapLayerMouseEvent) => {
      const { x, y } = event.point;
      const pinned = event.type === "click";
      if (
        map.isMoving() ||
        hasCultureFacilityAt(map, x, y) ||
        hasHospitalAt(map, x, y) ||
        hasTraditionalMarketAt(map, x, y)
      ) {
        if (!pinned) leave();
        return;
      }
      const seen = new Set<string>();
      const items: SchoolCardItem[] = [];
      for (const feature of event.features ?? []) {
        const key =
          typeof feature.properties?.cardKey === "string" ? feature.properties.cardKey : "";
        if (!key || seen.has(key)) continue;
        seen.add(key);
        const found = cardLookupRef.current.get(key);
        if (found) items.push(...found);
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

    map.on("mousemove", SCHOOL_POINTS_ID, show);
    map.on("mouseleave", SCHOOL_POINTS_ID, leave);
    map.on("click", SCHOOL_POINTS_ID, show);
    map.on("movestart", close);
    return () => {
      close();
      map.getCanvas().style.cursor = "";
      map.off("mousemove", SCHOOL_POINTS_ID, show);
      map.off("mouseleave", SCHOOL_POINTS_ID, leave);
      map.off("click", SCHOOL_POINTS_ID, show);
      map.off("movestart", close);
      for (const id of [LABELS_ID, SCHOOL_POINTS_ID]) if (map.getLayer(id)) map.removeLayer(id);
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
    const dim = muted && !selection;
    map.setPaintProperty(SCHOOL_POINTS_ID, "icon-opacity", [
      "match",
      ["get", "kind"],
      "university",
      dim ? 0.72 : 1,
      dim ? 0.45 : 0.75,
    ]);
    map.setPaintProperty(LABELS_ID, "text-opacity", dim ? 0.55 : 1);
    for (const id of [SCHOOL_POINTS_ID, LABELS_ID]) {
      map.setLayoutProperty(id, "visibility", enabled ? "visible" : "none");
    }
  }, [map, hasData, enabled, muted, selection]);

  if (!enabled) return null;
  const referenceDate = formatDate(data?.referenceDate ?? null);
  const first = selection?.items[0];
  const cardLayer = first
    ? first.kind === "university"
      ? `대학 · ${universities.statsYear ? `${universities.statsYear}년 공시` : (universities.referenceDate ?? "")}`
      : `학교 · ${data?.statsYear ? `${data.statsYear}년 공시` : (referenceDate ?? "")}`
    : "";
  const cardSwatch = first
    ? first.kind === "university"
      ? MAP_PALETTE[theme].universityHex
      : MAP_PALETTE[theme].accentHex
    : undefined;

  return (
    <>
      {first && selection && (
        <MapCard
          icon={GraduationCap}
          layer={cardLayer}
          title={schoolTitle(first)}
          sub={schoolSubtitle(first) || undefined}
          swatch={cardSwatch}
          point={selection.point}
          pinned={selection.pinned}
          onClose={selection.pinned ? () => setSelection(null) : undefined}
        >
          {selection.items.map((item, i) => {
            const founded = formatDate(item.founded ?? null);
            const hasDetails =
              item.kind === "university"
                ? item.students != null ||
                  item.enrolled != null ||
                  item.quota != null ||
                  item.faculty != null ||
                  founded != null ||
                  Boolean(item.homepage)
                : item.students != null ||
                  item.classes != null ||
                  item.teachers != null ||
                  founded != null;
            return (
              <div key={i} className={parts.stack}>
                {i > 0 && (
                  <>
                    <hr />
                    <h3 className={cardStyles.title}>
                      {schoolTitle(item)}
                      {schoolSubtitle(item) && <small>{schoolSubtitle(item)}</small>}
                    </h3>
                  </>
                )}
                {item.address && (
                  <p className={cardStyles.address}>{formatAddress(item.address)}</p>
                )}
                {hasDetails && <hr />}
                {item.students != null && (
                  <div className="dn-big">
                    <b className="dn-num">{formatCount(item.students)}명</b>
                    <small>재학생</small>
                  </div>
                )}
                {item.kind === "school"
                  ? (item.classes != null || item.teachers != null || founded != null) && (
                      <dl className="dn-kv dn-num">
                        {item.classes != null && (
                          <>
                            <dt>학급 수</dt>
                            <dd>
                              {formatCount(item.classes)}학급
                              {item.students != null && item.classes > 0
                                ? ` (학급당 ${formatRatio(item.students, item.classes)}명)`
                                : ""}
                            </dd>
                          </>
                        )}
                        {item.teachers != null && (
                          <>
                            <dt>수업교원</dt>
                            <dd>
                              {formatCount(item.teachers)}명
                              {item.students != null && item.teachers > 0
                                ? ` (1인당 ${formatRatio(item.students, item.teachers)}명)`
                                : ""}
                            </dd>
                          </>
                        )}
                        {founded && (
                          <>
                            <dt>설립일</dt>
                            <dd>{founded}</dd>
                          </>
                        )}
                      </dl>
                    )
                  : (item.enrolled != null ||
                      item.quota != null ||
                      item.faculty != null ||
                      founded != null ||
                      item.homepage) && (
                      <dl className="dn-kv dn-num">
                        {item.enrolled != null && (
                          <>
                            <dt>재적학생</dt>
                            <dd>{formatCount(item.enrolled)}명</dd>
                          </>
                        )}
                        {item.quota != null && (
                          <>
                            <dt>입학정원</dt>
                            <dd>{formatCount(item.quota)}명</dd>
                          </>
                        )}
                        {item.faculty != null && (
                          <>
                            <dt>전임교원</dt>
                            <dd>{formatCount(item.faculty)}명</dd>
                          </>
                        )}
                        {founded && (
                          <>
                            <dt>개교일</dt>
                            <dd>{founded}</dd>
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
            <div className={parts.ctl}>
              <Select<Level>
                label="학교급"
                prefix="학교급"
                options={LEVEL_OPTIONS}
                value={level}
                onChange={(next) => {
                  setSelection(null);
                  setLevel(next);
                }}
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
            {visiblePoints.features.length > 0 &&
              (zoom < NAME_ZOOM ? (
                <ZoomHint onZoom={map ? () => map.easeTo({ zoom: NAME_ZOOM }) : undefined}>
                  {zoom < POINT_ZOOM
                    ? "확대하면 학교 위치가 보입니다."
                    : "확대하면 학교 이름이 보입니다."}
                </ZoomHint>
              ) : (
                <Note>지도에서 학교를 가리키거나 누르면 상세 정보가 열립니다.</Note>
              ))}
            <DataDetails>
              <p>
                초·중·고는 기준일에 운영 중인 학교만 집계하며, 학생·학급·교원 수는 2026년
                학교알리미·대학알리미 공시를 결합했습니다.
              </p>
              <Source label="한국교육시설안전원 전국초중등학교위치표준데이터" href={SOURCE_URL} />
              <Source label="학교알리미 공개용 데이터 (2026년 공시)" href={SCHOOLINFO_URL} />
              <Source label="교육부 대학교 주소기반 좌표정보" href={UNIVERSITY_SOURCE_URL} />
              <Source label="대학알리미 재적 학생 현황 (2026년 공시)" href={ACADEMYINFO_URL} />
              <Source
                label="2026년 10월 대학정보공시의 폐교·통합 반영"
                href={UNIVERSITY_DISCLOSURE_URL}
              />
            </DataDetails>
          </div>,
          dock,
        )}
    </>
  );
}
