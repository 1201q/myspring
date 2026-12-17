import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Feature, FeatureCollection, MultiPolygon, Point, Polygon } from "geojson";
import { ShoppingBasket } from "lucide-react";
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
const SOURCE_URL = "https://www.data.go.kr/data/15012894/standard.do";
const FACILITY_SOURCE_URL = "https://www.data.go.kr/data/15052837/fileData.do";
const POINT_ZOOM = 9;
const NAME_ZOOM = 13;
const CATEGORIES = ["전체", "상설장", "상설·정기 병행", "정기장"] as const;
type CategoryFilter = (typeof CATEGORIES)[number];
const CATEGORY_OPTIONS = CATEGORIES.map((value) => ({ value, label: value }));
const EMPTY_MARKETS: FeatureCollection<Point> = { type: "FeatureCollection", features: [] };

function marketMarkerImage(fill: string, outline: string) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 34;
  const context = canvas.getContext("2d");
  if (!context) return null;
  const cx = 17;
  const cy = 17;
  const r = 11.5;
  context.beginPath();
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 3) * i - Math.PI / 6;
    const x = cx + r * Math.cos(angle);
    const y = cy + r * Math.sin(angle);
    if (i === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  }
  context.closePath();
  context.fillStyle = fill;
  context.fill();
  context.lineWidth = 2.2;
  context.strokeStyle = outline;
  context.stroke();

  context.beginPath();
  context.arc(cx, cy, 3.2, 0, Math.PI * 2);
  context.fillStyle = outline;
  context.fill();
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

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
  dock: HTMLElement | null;
  map: LibreMap | null;
  theme: Theme;
  zoom: number;
  boundary?: Polygon | MultiPolygon;
  areaName: string;
};

export default function TraditionalMarketOverlay({
  muted,
  enabled,
  dock,
  map,
  theme,
  zoom,
  boundary,
  areaName,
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
        "text-anchor": "top",
        "text-offset": [0, 0.85],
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
    const marker = marketMarkerImage(palette.marketHex, palette.mapLandHex);
    if (marker) {
      if (map.hasImage(MARKER_IMAGE_ID)) map.updateImage(MARKER_IMAGE_ID, marker);
      else map.addImage(MARKER_IMAGE_ID, marker, { pixelRatio: 2 });
    }
    map.setPaintProperty(LABELS_ID, "text-color", palette.inkHex);
    map.setPaintProperty(LABELS_ID, "text-halo-color", palette.mapLandHex);
  }, [map, hasData, theme]);

  useEffect(() => {
    if (!map || !hasData) return;
    const dim = muted && !selection;
    map.setPaintProperty(TRADITIONAL_MARKET_POINTS_ID, "icon-opacity", dim ? 0.48 : 0.88);
    map.setPaintProperty(LABELS_ID, "text-opacity", dim ? 0.55 : 1);
    for (const id of [TRADITIONAL_MARKET_POINTS_ID, LABELS_ID]) {
      map.setLayoutProperty(id, "visibility", enabled ? "visible" : "none");
    }
  }, [map, hasData, enabled, muted, selection]);

  if (!enabled) return null;

  const referenceDate = formatDate(data?.referenceDate ?? null);
  const first = selection?.items[0];
  const label = category === "전체" ? "전통시장" : category;

  return (
    <>
      {first && selection && (
        <MapCard
          icon={ShoppingBasket}
          layer={`전통시장${referenceDate ? ` · ${referenceDate}` : ""}`}
          title={first.name}
          sub={marketSubtitle(first) || undefined}
          swatch={MAP_PALETTE[theme].marketHex}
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
      {dock &&
        createPortal(
          <div className={parts.stack}>
            <StatHead
              title="전통시장"
              when={referenceDate && <When label="기준" value={referenceDate} />}
            />
            <div className={parts.ctl}>
              <Select<CategoryFilter>
                label="전통시장 유형"
                prefix="유형"
                options={CATEGORY_OPTIONS}
                value={category}
                onChange={(next) => {
                  setSelection(null);
                  setCategory(next);
                }}
              />
            </div>
            {!data && !failed && (
              <p className={dockStyles["dock-hint"]} role="status">
                전통시장 위치를 불러오는 중…
              </p>
            )}
            {failed && (
              <div className={dockStyles["dock-error"]} role="alert">
                전통시장 위치를 불러오지 못했습니다.
                <button type="button" onClick={() => setFailed(false)}>
                  다시 시도
                </button>
              </div>
            )}
            {data && !visibleMarkets && (
              <p className={dockStyles["dock-hint"]} role="status">
                선택 지역 경계를 불러오는 중…
              </p>
            )}
            {visibleMarkets && (
              <>
                <MarkerRow
                  color={MAP_PALETTE[theme].marketHex}
                  count={`${formatCount(visibleMarkets.length)}곳`}
                >
                  {areaName} {label}
                </MarkerRow>
                {totalStores > 0 && (
                  <Note>수록 시장 합계 점포 수 {formatCount(totalStores)}개</Note>
                )}
              </>
            )}
            {visibleMarkets && visibleMarkets.length === 0 && (
              <Note>선택한 지역에 해당 전통시장이 없습니다.</Note>
            )}
            {visiblePoints.features.length > 0 &&
              (zoom < NAME_ZOOM ? (
                <ZoomHint onZoom={map ? () => map.easeTo({ zoom: NAME_ZOOM }) : undefined}>
                  {zoom < POINT_ZOOM
                    ? "확대하면 전통시장 위치가 보입니다."
                    : "확대하면 시장 이름이 보입니다."}
                </ZoomHint>
              ) : (
                <Note>지도에서 시장을 가리키거나 누르면 상세 정보가 열립니다.</Note>
              ))}
            <DataDetails>
              <p>
                지방자치단체가 인정한 전국 전통시장{" "}
                {data?.totalCount ? `${formatCount(data.totalCount)}곳 중 ` : ""}좌표가 제공된{" "}
                {data ? `${formatCount(data.features.length)}곳` : ""}을 표시합니다
                {data?.excludedWithoutCoordinates
                  ? ` (원천 좌표 미제공 ${formatCount(data.excludedWithoutCoordinates)}곳 제외)`
                  : ""}
                . 아케이드·전용주차장 정보는 소상공인시장진흥공단 전통시장현황을 결합했습니다.
              </p>
              <Source label="소상공인시장진흥공단 전국전통시장표준데이터" href={SOURCE_URL} />
              <Source label="소상공인시장진흥공단 전통시장현황" href={FACILITY_SOURCE_URL} />
            </DataDetails>
          </div>,
          dock,
        )}
    </>
  );
}
