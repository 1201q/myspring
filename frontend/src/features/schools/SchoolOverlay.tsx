import { memo, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { Feature, FeatureCollection, MultiPolygon, Point, Polygon } from "geojson";
import { GraduationCap } from "lucide-react";
import type { Map as LibreMap } from "maplibre-gl";
import { fetchJson } from "../../lib/fetchJson";
import { formatAddress, formatCount, formatDate } from "../../lib/format";
import { createPolygonLocator } from "../../lib/geo";
import type { Theme } from "../../lib/theme";
import { DEFAULT_LAYER_STYLES, type PoiStyle } from "../../ui/layerStyles";
import { POI_LAYERS } from "../poi/poiLayers";
import { usePoiMapLayer } from "../poi/usePoiMapLayer";
import MapCard from "../../ui/MapCard";
import { LayerInlineError } from "../../ui/States";
import cardStyles from "../../ui/MapCard.module.css";
import parts from "../../ui/StatParts.module.css";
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

const LEVELS = ["전체", "초등학교", "중학교", "고등학교", "대학"] as const;
type Level = (typeof LEVELS)[number];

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
  menuSlot?: HTMLElement | null;
  map: LibreMap | null;
  theme: Theme;
  boundary?: Polygon | MultiPolygon;
  areaName: string;
  poiStyle?: PoiStyle;
};

function SchoolOverlay({
  muted,
  enabled,
  menuSlot,
  map,
  theme,
  boundary,
  areaName,
  poiStyle = DEFAULT_LAYER_STYLES.schools,
}: Props) {
  const [data, setData] = useState<SchoolData | null>(null);
  const [failed, setFailed] = useState(false);
  const [level, setLevel] = useState<Level>("전체");
  const showSchools = level !== "대학";
  const showUniversities = level === "전체" || level === "대학";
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

  const { selection, closeSelection, fill } = usePoiMapLayer<SchoolCardItem>({
    map,
    layer: POI_LAYERS.schools,
    data: hasData ? visiblePoints : null,
    cardLookup,
    enabled,
    theme,
    poiStyle,
    muted,
  });

  if (!enabled) return null;
  const referenceDate = formatDate(data?.referenceDate ?? null);
  const first = selection?.items[0];
  const cardLayer = first
    ? first.kind === "university"
      ? `대학 · ${universities.statsYear ? `${universities.statsYear}년 공시` : (universities.referenceDate ?? "")}`
      : `학교 · ${data?.statsYear ? `${data.statsYear}년 공시` : (referenceDate ?? "")}`
    : "";
  return (
    <>
      {first && selection && (
        <MapCard
          icon={GraduationCap}
          layer={cardLayer}
          title={schoolTitle(first)}
          sub={schoolSubtitle(first) || undefined}
          swatch={fill}
          swatchShape={poiStyle.shape}
          point={selection.point}
          pinned={selection.pinned}
          onClose={selection.pinned ? closeSelection : undefined}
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
      {menuSlot &&
        createPortal(
          <>
            <span className="lb">학교급</span>
            <div className="dn-pchips" role="group" aria-label="학교급">
              {LEVELS.map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={level === value}
                  onClick={() => {
                    closeSelection();
                    setLevel(value);
                  }}
                >
                  {value === "대학"
                    ? "대학"
                    : value === "초등학교"
                      ? "초"
                      : value === "중학교"
                        ? "중"
                        : value === "고등학교"
                          ? "고"
                          : "전체"}
                </button>
              ))}
            </div>
            {(failed || universities.error) && (
              <LayerInlineError
                message="일부 학교 자료를 불러오지 못했습니다."
                onRetry={() => {
                  if (failed) setFailed(false);
                  if (universities.error) universities.retry();
                }}
              />
            )}
            {!failed && !universities.error && (
              <p className="dn-menu-note dn-num">
                {areaName} ·{" "}
                {showSchools && visibleSchools
                  ? `초·중·고 ${formatCount(visibleSchools.length)}곳`
                  : showSchools
                    ? "불러오는 중…"
                    : ""}
                {showSchools && showUniversities ? " · " : ""}
                {showUniversities
                  ? universities.count !== undefined
                    ? `대학 ${formatCount(universities.count)}곳`
                    : "대학 불러오는 중…"
                  : ""}
              </p>
            )}
          </>,
          menuSlot,
        )}
    </>
  );
}

export default memo(SchoolOverlay);
