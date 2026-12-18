import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { FeatureCollection, MultiPolygon, Point, Polygon } from "geojson";
import { Landmark } from "lucide-react";
import type { Map as LibreMap, MapLayerMouseEvent } from "maplibre-gl";
import { fetchJson } from "../../lib/fetchJson";
import { formatAddress, formatCount, formatDate } from "../../lib/format";
import { createPolygonLocator } from "../../lib/geo";
import { MAP_PALETTE, type Theme } from "../../lib/theme";
import { CULTURE_POINTS_ID } from "./cultureLayers";
import MapCard, { type CardPoint } from "../../ui/MapCard";
import cardStyles from "../../ui/MapCard.module.css";
import parts from "../../ui/StatParts.module.css";
import { ZoomHint } from "../../ui/StatParts";
import { Select } from "../../ui/parts";

type Facility = {
  name: string;
  category: string;
  address?: string;
  area?: number;
  visitors?: number;
  index?: number;
};
type CultureData = FeatureCollection<Point, Facility> & { referenceDate: string };

const SOURCE_ID = "culture-facilities";
const MARKER_ID = "culture-facility-marker";
const POINT_ZOOM = 8;

type Props = {
  muted: boolean;
  menuSlot?: HTMLElement | null;
  map: LibreMap | null;
  theme: Theme;
  zoom: number;
  boundary?: Polygon | MultiPolygon;
  areaName: string;
};

export default function CultureOverlay({
  muted,
  menuSlot,
  map,
  theme,
  zoom,
  boundary,
  areaName,
}: Props) {
  const [selection, setSelection] = useState<{ point: CardPoint; facilities: Facility[] } | null>(
    null,
  );
  const [data, setData] = useState<CultureData | null>(null);
  const [category, setCategory] = useState("");
  const categories = useMemo(
    () => [
      "",
      ...new Set(data?.features.map(({ properties }) => properties.category).filter(Boolean)),
    ],
    [data],
  );
  const [failed, setFailed] = useState(false);
  const visible = useMemo(() => {
    if (!data || !boundary) return null;
    const locate = createPolygonLocator([boundary]);
    return {
      ...data,
      features: data.features.filter(
        ({
          geometry: {
            coordinates: [lng, lat],
          },
        }) => locate(lng, lat) >= 0,
      ),
    };
  }, [data, boundary]);
  const count = useMemo(() => {
    if (!visible) return 0;
    if (!category) return visible.features.length;
    return visible.features.filter(({ properties }) => properties.category === category).length;
  }, [visible, category]);

  useEffect(() => {
    if (data || failed) return;
    const controller = new AbortController();
    fetchJson<CultureData>("/data/culture-facilities.local.geojson", {
      signal: controller.signal,
      timeout: 30000,
      error: "문화시설 자료를 불러오지 못했습니다.",
    })
      .then((snapshot) => {
        if (
          snapshot.type !== "FeatureCollection" ||
          !snapshot.features?.length ||
          !snapshot.referenceDate
        ) {
          throw new Error("문화시설 자료 형식이 올바르지 않습니다.");
        }
        if (!controller.signal.aborted) setData(snapshot);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [data, failed]);

  useEffect(() => {
    if (!map || !visible) return;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 24;
    const context = canvas.getContext("2d");
    if (!context) return;
    const palette = MAP_PALETTE[theme];
    context.beginPath();
    context.arc(12, 12, 8, 0, Math.PI * 2);
    context.fillStyle = palette.cultureHex;
    context.fill();
    context.strokeStyle = palette.mapLandHex;
    context.lineWidth = 2;
    context.stroke();
    map.addImage(MARKER_ID, context.getImageData(0, 0, 24, 24), { pixelRatio: 2 });
    map.addSource(SOURCE_ID, { type: "geojson", data: visible });
    map.addLayer({
      id: CULTURE_POINTS_ID,
      type: "symbol",
      source: SOURCE_ID,
      minzoom: POINT_ZOOM,
      layout: {
        "icon-image": MARKER_ID,
        "icon-allow-overlap": true,
        "icon-ignore-placement": true,
        "icon-size": ["interpolate", ["linear"], ["zoom"], POINT_ZOOM, 0.45, 14, 0.77],
      },
    });

    const close = () => setSelection(null);
    const openFacility = ({ features, point }: MapLayerMouseEvent) => {
      const shown = new Set<string | number>();
      const facilities: Facility[] = [];
      for (const feature of features ?? []) {
        if (feature.id !== undefined) {
          if (shown.has(feature.id)) continue;
          shown.add(feature.id);
        }
        facilities.push(feature.properties as Facility);
      }
      if (facilities.length) setSelection({ point: { x: point.x, y: point.y }, facilities });
    };
    map.on("click", CULTURE_POINTS_ID, openFacility);
    map.on("movestart", close);
    return () => {
      close();
      map.off("movestart", close);
      map.off("click", CULTURE_POINTS_ID, openFacility);
      if (map.getLayer(CULTURE_POINTS_ID)) map.removeLayer(CULTURE_POINTS_ID);
      if (map.getSource(SOURCE_ID)) map.removeSource(SOURCE_ID);
      if (map.hasImage(MARKER_ID)) map.removeImage(MARKER_ID);
    };
  }, [map, theme, visible]);

  useEffect(() => {
    if (map?.getLayer(CULTURE_POINTS_ID)) {
      map.setFilter(CULTURE_POINTS_ID, category ? ["==", ["get", "category"], category] : null);
    }
  }, [map, theme, visible, category]);

  useEffect(() => {
    if (map?.getLayer(CULTURE_POINTS_ID))
      map.setPaintProperty(CULTURE_POINTS_ID, "icon-opacity", muted && !selection ? 0.45 : 0.75);
  }, [map, visible, theme, muted, selection]);

  const first = selection?.facilities[0];
  const referenceDate = formatDate(data?.referenceDate ?? null);
  return (
    <>
      {first && selection && (
        <MapCard
          icon={Landmark}
          layer={`문화시설 · ${referenceDate}`}
          title={first.name}
          sub={first.category}
          point={selection.point}
          pinned
          onClose={() => setSelection(null)}
        >
          {selection.facilities.map((facility, i) => (
            <div key={i} className={parts.stack}>
              {i > 0 && (
                <>
                  <hr />
                  <h3 className={cardStyles.title}>
                    {facility.name}
                    <small>{facility.category}</small>
                  </h3>
                </>
              )}
              {facility.address && (
                <p className={cardStyles.address}>{formatAddress(facility.address)}</p>
              )}
              {(facility.visitors != null || facility.area != null || facility.index != null) && (
                <hr />
              )}
              {facility.visitors != null && (
                <div className="dn-big">
                  <b className="dn-num">{formatCount(facility.visitors)}명</b>
                  <small>연간 이용자</small>
                </div>
              )}
              {(facility.area != null || facility.index != null) && (
                <dl className="dn-kv dn-num">
                  {facility.area != null && (
                    <>
                      <dt>면적</dt>
                      <dd>{formatCount(facility.area)}㎡</dd>
                    </>
                  )}
                  {facility.index != null && (
                    <>
                      <dt>영향지수</dt>
                      <dd title={String(facility.index)}>
                        {facility.index.toLocaleString("ko-KR", { maximumSignificantDigits: 3 })}
                      </dd>
                    </>
                  )}
                </dl>
              )}
            </div>
          ))}
        </MapCard>
      )}
      {menuSlot &&
        createPortal(
          <>
            {data && (
              <Select<string>
                label="문화시설 유형"
                prefix="유형"
                options={categories.map((value) => ({ value, label: value || "전체" }))}
                value={category}
                onChange={(value) => {
                  setSelection(null);
                  setCategory(value);
                }}
              />
            )}
            {failed ? (
              <p className="dn-menu-note" role="alert">
                문화시설 자료를 불러오지 못했습니다.{" "}
                <button type="button" className="dn-btn is-xs" onClick={() => setFailed(false)}>
                  다시 시도
                </button>
              </p>
            ) : (
              <p className="dn-menu-note dn-num">
                {areaName} · {visible ? `${formatCount(count)}곳` : "불러오는 중…"}
              </p>
            )}
            {count > 0 && zoom < POINT_ZOOM && (
              <ZoomHint onZoom={map ? () => map.easeTo({ zoom: POINT_ZOOM + 1 }) : undefined}>
                줌 {POINT_ZOOM}부터 보입니다
              </ZoomHint>
            )}
          </>,
          menuSlot,
        )}
    </>
  );
}
