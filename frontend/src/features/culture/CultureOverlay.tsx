import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { FeatureCollection, MultiPolygon, Point, Polygon } from "geojson";
import { Popup, type Map as LibreMap, type MapLayerMouseEvent } from "maplibre-gl";
import { fetchJson } from "../../lib/fetchJson";
import { formatCount, formatDate } from "../../lib/format";
import { createPolygonLocator } from "../../lib/geo";
import { MAP_PALETTE, type Theme } from "../../lib/theme";
import dockStyles from "../../ui/DockContent.module.css";
import { Note, Source, StatHead, When, ZoomHint } from "../../ui/StatParts";
import { CULTURE_POINTS_ID } from "./cultureLayers";
import styles from "./CultureOverlay.module.css";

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
const SOURCE_URL =
  "https://www.bigdata-culture.kr/bigdata/user/data_market/detail.do?id=f41966cf-a563-40da-875c-5c317faee505";

type Props = {
  dock: HTMLElement | null;
  map: LibreMap | null;
  theme: Theme;
  zoom: number;
  boundary?: Polygon | MultiPolygon;
  areaName: string;
};

export default function CultureOverlay({ dock, map, theme, zoom, boundary, areaName }: Props) {
  const [data, setData] = useState<CultureData | null>(null);
  const [failed, setFailed] = useState(false);
  const visible = useMemo(() => {
    if (!data || !boundary) return null;
    const locate = createPolygonLocator([boundary]);
    return {
      ...data,
      features: data.features.filter(({ geometry: { coordinates: [lng, lat] } }) => locate(lng, lat) >= 0),
    };
  }, [data, boundary]);

  useEffect(() => {
    if (data || failed) return;
    const controller = new AbortController();
    fetchJson<CultureData>("/data/culture-facilities.local.geojson", {
      signal: controller.signal,
      timeout: 30000,
      error: "문화시설 자료를 불러오지 못했습니다.",
    }).then((snapshot) => {
      if (snapshot.type !== "FeatureCollection" || !snapshot.features?.length || !snapshot.referenceDate) {
        throw new Error("문화시설 자료 형식이 올바르지 않습니다.");
      }
      if (!controller.signal.aborted) setData(snapshot);
    }).catch(() => {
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
    context.fillStyle = `rgb(${palette.stat[4].join(" ")})`;
    context.strokeStyle = palette.mapLandHex;
    context.lineWidth = 2;
    context.fillRect(4, 4, 16, 16);
    context.strokeRect(4, 4, 16, 16);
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
        "icon-size": ["interpolate", ["linear"], ["zoom"], POINT_ZOOM, 0.7, 14, 1.2],
      },
    });

    const popup = new Popup({ className: styles.popup, offset: 9, maxWidth: "260px" });
    const openFacility = ({ features, lngLat }: MapLayerMouseEvent) => {
      if (!features?.length) return;
      const content = document.createElement("div");
      const shown = new Set<string | number>();
      for (const feature of features) {
        if (feature.id !== undefined) {
          if (shown.has(feature.id)) continue;
          shown.add(feature.id);
        }
        const facility = feature.properties as Facility;
        const title = document.createElement("strong");
        title.textContent = facility.name;
        const description = document.createElement("p");
        description.textContent = [
          facility.category,
          facility.address,
          facility.area != null ? `면적 ${formatCount(facility.area)}㎡` : null,
          facility.visitors != null ? `연간 이용자 ${formatCount(facility.visitors)}명` : null,
          facility.index != null
            ? `영향지수 ${facility.index.toLocaleString("ko-KR", { maximumFractionDigits: 6 })}`
            : null,
        ].filter(Boolean).join("\n");
        content.append(title, description);
      }
      popup.setLngLat(lngLat).setDOMContent(content).addTo(map);
    };
    map.on("click", CULTURE_POINTS_ID, openFacility);
    return () => {
      popup.remove();
      map.off("click", CULTURE_POINTS_ID, openFacility);
      if (map.getLayer(CULTURE_POINTS_ID)) map.removeLayer(CULTURE_POINTS_ID);
      if (map.getSource(SOURCE_ID)) map.removeSource(SOURCE_ID);
      if (map.hasImage(MARKER_ID)) map.removeImage(MARKER_ID);
    };
  }, [map, theme, visible]);

  if (!dock) return null;
  const referenceDate = formatDate(data?.referenceDate ?? null);
  return createPortal(
    <>
      <StatHead title="문화시설" when={referenceDate && <When label="기준" value={referenceDate} />} />
      {!data && !failed && (
        <p className={dockStyles["dock-hint"]} role="status">문화시설을 불러오는 중…</p>
      )}
      {failed && (
        <div className={dockStyles["dock-error"]} role="alert">
          로컬 문화시설 자료를 불러오지 못했습니다.
          <button type="button" onClick={() => setFailed(false)}>다시 시도</button>
        </div>
      )}
      {data && !visible && (
        <p className={dockStyles["dock-hint"]} role="status">선택 지역 경계를 불러오는 중…</p>
      )}
      {visible && <Note>{areaName} 문화시설 {formatCount(visible.features.length)}곳</Note>}
      {!!visible?.features.length && (zoom < POINT_ZOOM
        ? <ZoomHint onZoom={map ? () => map.easeTo({ zoom: POINT_ZOOM + 1 }) : undefined}>
            확대하면 문화시설 위치가 보입니다.
          </ZoomHint>
        : <Note>보라색 사각형을 누르면 시설 정보를 볼 수 있습니다.</Note>)}
      <Source label="한국문화정보원 문화역세권" href={SOURCE_URL} />
    </>,
    dock,
  );
}
