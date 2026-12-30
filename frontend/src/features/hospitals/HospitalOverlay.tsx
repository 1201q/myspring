import { indexPoiCards } from "../poi/poiInteraction";
import { memo, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { FeatureCollection, MultiPolygon, Point, Polygon } from "geojson";
import { Hospital } from "lucide-react";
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

const GRADES = ["전체", "상급종합", "종합병원"] as const;
type GradeFilter = (typeof GRADES)[number];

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

function HospitalOverlay({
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

  const { visiblePoints, cardLookup } = useMemo(
    () => indexPoiCards("hospital", visibleHospitals),
    [visibleHospitals],
  );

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

  const { selection, closeSelection, fill } = usePoiMapLayer<HospitalProperties>({
    map,
    layer: POI_LAYERS.hospitals,
    data: hasData ? visiblePoints : null,
    cardLookup,
    enabled,
    theme,
    poiStyle,
    muted,
  });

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
          swatch={fill}
          swatchShape={poiStyle.shape}
          point={selection.point}
          pinned={selection.pinned}
          onClose={selection.pinned ? closeSelection : undefined}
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
                    closeSelection();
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

export default memo(HospitalOverlay);
