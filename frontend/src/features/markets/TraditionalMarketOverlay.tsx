import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Feature, FeatureCollection, MultiPolygon, Point, Polygon } from "geojson";
import { ShoppingBasket } from "lucide-react";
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
import { hasHospitalAt } from "../hospitals/hospitalLayers";
import { TRADITIONAL_MARKET_POINTS_ID } from "./marketLayers";
import styles from "./TraditionalMarketOverlay.module.css";

type MarketCategory = "상설장" | "상설·정기 병행" | "정기장";

type TraditionalMarketProperties = {
  name: string;
  type: string;
  category: MarketCategory;
  cycle?: string;
  address?: string;
  stores?: number;
  items?: string;
  vouchers?: string;
  parking?: boolean;
  toilet?: boolean;
  openedYear?: number;
  arcade?: boolean;
  dedicatedParking?: boolean;
};

type TraditionalMarketData = FeatureCollection<Point, TraditionalMarketProperties> & {
  referenceDate: string;
  totalCount?: number;
  excludedWithoutCoordinates?: number;
};

type Selection = {
  point: CardPoint;
  items: TraditionalMarketProperties[];
  pinned: boolean;
};

const SOURCE_ID = "traditional-markets";
const LABELS_ID = "traditional-market-labels";
const MARKER_IMAGE_ID = "traditional-market-badge";
const POINT_ZOOM = 9;
const NAME_ZOOM = 13;
const CATEGORIES = ["전체", "상설장", "상설·정기 병행", "정기장"] as const;
type CategoryFilter = (typeof CATEGORIES)[number];
const EMPTY_MARKETS: FeatureCollection<Point> = { type: "FeatureCollection", features: [] };

function marketSubtitle(item: TraditionalMarketProperties) {
  const cycleText = item.cycle && item.cycle !== "매일" ? item.cycle : undefined;
  return [item.type, cycleText].filter(Boolean).join(" · ");
}

function facilitySummary(item: TraditionalMarketProperties) {
  const tags: string[] = [];
  if (item.dedicatedParking) tags.push("전용주차장");
  else if (item.parking) tags.push("주차장");
  if (item.arcade) tags.push("아케이드");
  if (item.toilet) tags.push("공중화장실");
  return tags.length ? tags.join(" · ") : null;
}

function itemList(items?: string) {
  if (!items) return [];
  return items
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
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

export default function TraditionalMarketOverlay({
  muted,
  enabled,
  menuSlot,
  map,
  theme,
  boundary,
  areaName,
  poiStyle = DEFAULT_LAYER_STYLES.markets,
}: Props) {
  const [data, setData] = useState<TraditionalMarketData | null>(null);
  const [failed, setFailed] = useState(false);
  const [category, setCategory] = useState<CategoryFilter>("전체");
  const [selection, setSelection] = useState<Selection | null>(null);

  const locate = useMemo(
    () => (enabled && boundary ? createPolygonLocator([boundary]) : null),
    [boundary, enabled],
  );

  const regionalMarkets = useMemo(() => {
    if (!data || !locate) return null;
    return data.features.filter(
      ({
        geometry: {
          coordinates: [lng, lat],
        },
      }) => locate(lng, lat) >= 0,
    );
  }, [data, locate]);

  const visibleMarkets = useMemo(() => {
    if (!regionalMarkets) return null;
    return category === "전체"
      ? regionalMarkets
      : regionalMarkets.filter(({ properties }) => properties.category === category);
  }, [regionalMarkets, category]);

  const totalStores = useMemo(
    () => (visibleMarkets ?? []).reduce((sum, { properties }) => sum + (properties.stores ?? 0), 0),
    [visibleMarkets],
  );

  const { visiblePoints, cardLookup } = useMemo(() => {
    const lookup = new Map<string, TraditionalMarketProperties>();
    const features: Feature<Point>[] = (visibleMarkets ?? []).map((feature, index) => {
      const cardKey = `market:${feature.id ?? index}`;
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
  }, [visibleMarkets]);

  const cardLookupRef = useRef(cardLookup);
  useEffect(() => {
    cardLookupRef.current = cardLookup;
  }, [cardLookup]);

  const hasData = data !== null;

  useEffect(() => {
    if (!enabled || data || failed) return;
    const controller = new AbortController();
    fetchJson<TraditionalMarketData>("/data/traditional-markets.geojson", {
      signal: controller.signal,
      timeout: 30000,
      error: "전통시장 위치를 불러오지 못했습니다.",
    })
      .then((snapshot) => {
        if (controller.signal.aborted) return;
        if (
          snapshot.type !== "FeatureCollection" ||
          !Array.isArray(snapshot.features) ||
          !snapshot.features.length ||
          !snapshot.referenceDate
        ) {
          throw new Error("전통시장 데이터 형식이 올바르지 않습니다.");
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
    map.addSource(SOURCE_ID, { type: "geojson", data: EMPTY_MARKETS });
    const before = map.getStyle().layers.find((layer) => layer.type === "symbol")?.id;
    map.addLayer(
      {
        id: TRADITIONAL_MARKET_POINTS_ID,
        type: "symbol",
        source: SOURCE_ID,
        minzoom: POINT_ZOOM,
        layout: {
          visibility: "none",
          "icon-image": MARKER_IMAGE_ID,
          "icon-size": ["interpolate", ["linear"], ["zoom"], POINT_ZOOM, 0.44, NAME_ZOOM, 0.74],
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
      minzoom: NAME_ZOOM,
      layout: {
        visibility: "none",
        "text-field": ["get", "name"],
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
      if (map.isMoving() || hasCultureFacilityAt(map, x, y) || hasHospitalAt(map, x, y)) {
        if (!pinned) leave();
        return;
      }
      const seen = new Set<string>();
      const items: TraditionalMarketProperties[] = [];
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

    map.on("mousemove", TRADITIONAL_MARKET_POINTS_ID, show);
    map.on("mouseleave", TRADITIONAL_MARKET_POINTS_ID, leave);
    map.on("click", TRADITIONAL_MARKET_POINTS_ID, show);
    map.on("movestart", close);
    return () => {
      close();
      map.getCanvas().style.cursor = "";
      map.off("mousemove", TRADITIONAL_MARKET_POINTS_ID, show);
      map.off("mouseleave", TRADITIONAL_MARKET_POINTS_ID, leave);
      map.off("click", TRADITIONAL_MARKET_POINTS_ID, show);
      map.off("movestart", close);
      for (const id of [LABELS_ID, TRADITIONAL_MARKET_POINTS_ID]) {
        if (map.getLayer(id)) map.removeLayer(id);
      }
      if (map.getSource(SOURCE_ID)) map.removeSource(SOURCE_ID);
      if (map.hasImage(MARKER_IMAGE_ID)) map.removeImage(MARKER_IMAGE_ID);
    };
  }, [map, hasData]);

  useEffect(() => {
    map?.getSource<GeoJSONSource>(SOURCE_ID)?.setData(visiblePoints);
  }, [map, visiblePoints]);

  useEffect(() => {
    if (!map || !hasData) return;
    const palette = MAP_PALETTE[theme];
    const fill = palette.mark[poiStyle.color] ?? palette.marketHex;
    const marker = createPoiMarkerImage(poiStyle.shape, fill, palette.mapLandHex, { size: 21 });
    if (marker) {
      if (map.hasImage(MARKER_IMAGE_ID)) map.updateImage(MARKER_IMAGE_ID, marker);
      else map.addImage(MARKER_IMAGE_ID, marker, { pixelRatio: 2 });
    }
    const scale = POI_SIZE_SCALE[poiStyle.size];
    if (map.getLayer(TRADITIONAL_MARKET_POINTS_ID)) {
      map.setLayoutProperty(TRADITIONAL_MARKET_POINTS_ID, "icon-size", [
        "interpolate",
        ["linear"],
        ["zoom"],
        POINT_ZOOM,
        0.44 * scale,
        NAME_ZOOM,
        0.74 * scale,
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
    map.setPaintProperty(TRADITIONAL_MARKET_POINTS_ID, "icon-opacity", dim ? 0.48 : 0.88);
    map.setPaintProperty(LABELS_ID, "text-opacity", dim ? 0.55 : 1);
    map.setLayoutProperty(TRADITIONAL_MARKET_POINTS_ID, "visibility", enabled ? "visible" : "none");
    map.setLayoutProperty(
      LABELS_ID,
      "visibility",
      enabled && poiStyle.showLabel ? "visible" : "none",
    );
  }, [map, hasData, enabled, muted, selection, poiStyle.showLabel]);

  if (!enabled) return null;

  const referenceDate = formatDate(data?.referenceDate ?? null);
  const first = selection?.items[0];

  return (
    <>
      {first && selection && (
        <MapCard
          icon={ShoppingBasket}
          layer={`전통시장${referenceDate ? ` · ${referenceDate}` : ""}`}
          title={first.name}
          sub={marketSubtitle(first) || undefined}
          swatch={MAP_PALETTE[theme].mark[poiStyle.color] ?? MAP_PALETTE[theme].marketHex}
          swatchShape={poiStyle.shape}
          point={selection.point}
          pinned={selection.pinned}
          onClose={selection.pinned ? () => setSelection(null) : undefined}
        >
          {selection.items.map((item, i) => {
            const facilities = facilitySummary(item);
            const goods = itemList(item.items);
            const hasMetaRows =
              Boolean(facilities) || Boolean(item.vouchers) || item.openedYear != null;
            const hasDetails = item.stores != null || hasMetaRows || goods.length > 0;
            return (
              <div key={i} className={parts.stack}>
                {i > 0 && (
                  <>
                    <hr />
                    <h3 className={cardStyles.title}>
                      {item.name}
                      {marketSubtitle(item) && <small>{marketSubtitle(item)}</small>}
                    </h3>
                  </>
                )}
                {item.address && (
                  <p className={cardStyles.address}>{formatAddress(item.address)}</p>
                )}
                {hasDetails && <hr />}
                {item.stores != null && (
                  <div className="dn-big">
                    <b className="dn-num">{formatCount(item.stores)}개</b>
                    <small>점포 수</small>
                  </div>
                )}
                {hasMetaRows && (
                  <dl className="dn-kv dn-num">
                    {facilities && (
                      <>
                        <dt>편의시설</dt>
                        <dd>{facilities}</dd>
                      </>
                    )}
                    {item.vouchers && (
                      <>
                        <dt>상품권</dt>
                        <dd>{item.vouchers}</dd>
                      </>
                    )}
                    {item.openedYear != null && (
                      <>
                        <dt>개설연도</dt>
                        <dd>{item.openedYear}년</dd>
                      </>
                    )}
                  </dl>
                )}
                {goods.length > 0 && (
                  <div className={styles.itemsBlock}>
                    <p className="dn-sechead">취급품목</p>
                    <ul className={styles.items}>
                      {goods.map((good) => (
                        <li key={good}>{good}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            );
          })}
        </MapCard>
      )}
      {menuSlot &&
        createPortal(
          <>
            <span className="lb">유형</span>
            <div className="dn-pchips" role="group" aria-label="전통시장 유형">
              {CATEGORIES.map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={category === value}
                  onClick={() => {
                    setSelection(null);
                    setCategory(value);
                  }}
                >
                  {value === "상설·정기 병행" ? "병행" : value}
                </button>
              ))}
            </div>
            {failed ? (
              <LayerInlineError
                message="전통시장 자료를 불러오지 못했습니다."
                onRetry={() => setFailed(false)}
              />
            ) : (
              <p className="dn-menu-note dn-num">
                {areaName} ·{" "}
                {visibleMarkets
                  ? `${formatCount(visibleMarkets.length)}곳${totalStores > 0 ? ` · ${formatCount(totalStores)}개 점포` : ""}`
                  : "불러오는 중…"}
              </p>
            )}
          </>,
          menuSlot,
        )}
    </>
  );
}
