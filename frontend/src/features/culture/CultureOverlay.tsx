import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { FeatureCollection, MultiPolygon, Point, Polygon } from "geojson";
import { Landmark } from "lucide-react";
import type { Map as LibreMap, MapLayerMouseEvent } from "maplibre-gl";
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
import { CULTURE_POINTS_ID } from "./cultureLayers";
import MapCard, { type CardPoint } from "../../ui/MapCard";
import { LayerInlineError } from "../../ui/States";
import cardStyles from "../../ui/MapCard.module.css";
import parts from "../../ui/StatParts.module.css";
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
const LABELS_ID = "culture-facility-labels";
const MARKER_ID = "culture-facility-marker";
const POINT_ZOOM = 8;
const NAME_ZOOM = 14;

type Props = {
  muted: boolean;
  menuSlot?: HTMLElement | null;
  map: LibreMap | null;
  theme: Theme;
  boundary?: Polygon | MultiPolygon;
  areaName: string;
  poiStyle?: PoiStyle;
};

export default function CultureOverlay({
  muted,
  menuSlot,
  map,
  theme,
  boundary,
  areaName,
  poiStyle = DEFAULT_LAYER_STYLES.culture,
}: Props) {
  const [selection, setSelection] = useState<{
    point: CardPoint;
    facilities: Facility[];
    pinned: boolean;
  } | null>(null);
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
    const palette = MAP_PALETTE[theme];
    const fill = palette.mark[poiStyle.color] ?? palette.cultureHex;
    const marker = createPoiMarkerImage(poiStyle.shape, fill, palette.mapLandHex, { size: 18 });
    if (!marker) return;
    map.addImage(MARKER_ID, marker, { pixelRatio: 2 });
    map.addSource(SOURCE_ID, { type: "geojson", data: visible });
    const scale = POI_SIZE_SCALE[poiStyle.size];
    map.addLayer({
      id: CULTURE_POINTS_ID,
      type: "symbol",
      source: SOURCE_ID,
      minzoom: POINT_ZOOM,
      layout: {
        "icon-image": MARKER_ID,
        "icon-allow-overlap": true,
        "icon-ignore-placement": true,
        "icon-size": [
          "interpolate",
          ["linear"],
          ["zoom"],
          POINT_ZOOM,
          0.45 * scale,
          14,
          0.77 * scale,
        ],
      },
    });
    map.addLayer({
      id: LABELS_ID,
      type: "symbol",
      source: SOURCE_ID,
      minzoom: NAME_ZOOM,
      layout: {
        visibility: poiStyle.showLabel ? "visible" : "none",
        "text-field": ["get", "name"],
        "text-font": ["Noto Sans Regular"],
        "text-size": 11,
        "text-max-width": 8,
        "text-padding": 4,
        "text-anchor": "top",
        "text-offset": [0, POI_LABEL_OFFSET[poiStyle.size]],
      },
      paint: {
        "text-color": palette.inkMutedHex,
        "text-halo-color": palette.mapLandHex,
        "text-halo-width": 1.5,
      },
    });

    const close = () => setSelection(null);
    const leave = () => {
      map.getCanvas().style.cursor = "";
      setSelection((current) => (current?.pinned ? current : null));
    };
    const show = (event: MapLayerMouseEvent) => {
      const pinned = event.type === "click";
      if (map.isMoving()) {
        if (!pinned) leave();
        return;
      }
      const shown = new Set<string | number>();
      const facilities: Facility[] = [];
      for (const feature of event.features ?? []) {
        if (feature.id !== undefined) {
          if (shown.has(feature.id)) continue;
          shown.add(feature.id);
        }
        facilities.push(feature.properties as Facility);
      }
      if (!facilities.length) {
        if (!pinned) leave();
        return;
      }
      map.getCanvas().style.cursor = "pointer";
      setSelection((current) =>
        current?.pinned && !pinned
          ? current
          : { point: { x: event.point.x, y: event.point.y }, facilities, pinned },
      );
    };
    map.on("mousemove", CULTURE_POINTS_ID, show);
    map.on("mouseleave", CULTURE_POINTS_ID, leave);
    map.on("click", CULTURE_POINTS_ID, show);
    map.on("movestart", close);
    return () => {
      close();
      map.getCanvas().style.cursor = "";
      map.off("movestart", close);
      map.off("mousemove", CULTURE_POINTS_ID, show);
      map.off("mouseleave", CULTURE_POINTS_ID, leave);
      map.off("click", CULTURE_POINTS_ID, show);
      if (map.getLayer(LABELS_ID)) map.removeLayer(LABELS_ID);
      if (map.getLayer(CULTURE_POINTS_ID)) map.removeLayer(CULTURE_POINTS_ID);
      if (map.getSource(SOURCE_ID)) map.removeSource(SOURCE_ID);
      if (map.hasImage(MARKER_ID)) map.removeImage(MARKER_ID);
    };
  }, [map, theme, visible, poiStyle]);

  useEffect(() => {
    const filter = category ? (["==", ["get", "category"], category] as const) : null;
    if (map?.getLayer(CULTURE_POINTS_ID)) {
      map.setFilter(CULTURE_POINTS_ID, filter as never);
    }
    if (map?.getLayer(LABELS_ID)) {
      map.setFilter(LABELS_ID, filter as never);
    }
  }, [map, theme, visible, category, poiStyle]);

  useEffect(() => {
    const dim = muted && !selection;
    if (map?.getLayer(CULTURE_POINTS_ID))
      map.setPaintProperty(CULTURE_POINTS_ID, "icon-opacity", dim ? 0.45 : 0.75);
    if (map?.getLayer(LABELS_ID))
      map.setPaintProperty(LABELS_ID, "text-opacity", dim ? 0.55 : 1);
  }, [map, visible, theme, muted, selection, poiStyle]);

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
          swatch={MAP_PALETTE[theme].mark[poiStyle.color] ?? MAP_PALETTE[theme].cultureHex}
          swatchShape={poiStyle.shape}
          point={selection.point}
          pinned={selection.pinned}
          onClose={selection.pinned ? () => setSelection(null) : undefined}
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
              <LayerInlineError
                message="문화시설 자료를 불러오지 못했습니다."
                onRetry={() => setFailed(false)}
              />
            ) : (
              <p className="dn-menu-note dn-num">
                {areaName} · {visible ? `${formatCount(count)}곳` : "불러오는 중…"}
              </p>
            )}
          </>,
          menuSlot,
        )}
    </>
  );
}
