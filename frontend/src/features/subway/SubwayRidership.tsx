import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import type { FeatureCollection, Point } from "geojson";
import { Popup } from "maplibre-gl";
import type {
  ExpressionSpecification,
  GeoJSONSource,
  Map as LibreMap,
  MapLayerMouseEvent,
} from "maplibre-gl";
import { createPortal } from "react-dom";
import cardStyles from "../../ui/MapCard.module.css";
import { StatHead, When } from "../../ui/StatParts";
import { ExternalLink, X } from "lucide-react";
import { fetchJson } from "../../lib/fetchJson";
import { MAP_PALETTE } from "../../lib/theme";
import type { Theme } from "../../lib/theme";
import { formatMonth } from "../playback/playbackSeries";
import dockStyles from "../../ui/DockContent.module.css";
import styles from "./SubwayOverlay.module.css";
import { RankFoot, RankHint, RankRows, RankScope, RankSearch } from "../../ui/RankList";
import { publicFiles } from "./ridershipFeeds";
import {
  RIDERSHIP_MIN_ZOOM as MIN_ZOOM,
  RIDERSHIP_SOURCE_ID,
  metropolitanShifts,
  stationLayerId,
  stationShifts,
} from "./ridershipLayers";
import { stackMapPanel } from "../../ui/mapPanelStack";
import { claimPinnedPopup, isAnyPopupPinned } from "../../ui/mapPopupFocus";
import { useScrollFade } from "../../ui/useScrollFade";

type MonthlyCount = [boardings: number, alightings: number, days: number];
type Station = {
  id: string;
  label: string;
  coordinates: [number, number];
  routes: string[];
  shift: number;
  months: Record<string, MonthlyCount>;
  sourceChanges?: Record<string, string>;
};
type Source = { source: string; provider?: string };
type Ridership = Source & {
  months: string[];
  stations: Station[];
  sourceOverride?: Source & { from: string };
  sources?: Record<string, Source>;
};
type Props = {
  map: LibreMap | null;
  enabled: boolean;
  showCircles: boolean;
  region: string;
  month: number | null;
  route: string;
  /** 범례 본문(원 크기 범례). */
  dock: HTMLElement | null;
  /** 순위 패널 '역' 탭 본문. 하차 많은 역 목록을 여기에 그립니다. */
  rankBody: HTMLElement | null;
  /** 이 지역에 승하차 자료가 있어 '역' 탭을 붙일지. */
  onRankAvailable: (available: boolean) => void;
  theme: Theme;
  lines: ReadonlyArray<{ id: string; name: string; color: string }>;
};

const LEGEND = [1000, 10000, 30000];
const number = new Intl.NumberFormat("ko-KR");
const daily = ([, alightings, days]: MonthlyCount) => Math.round(alightings / days);
/** 원 반지름(px): 면적이 하루 평균 하차에 비례. 지도 레이어와 범례가 같은 식을 씁니다. */
const radiusOf = (value: number) => Math.max(3, 0.13 * Math.sqrt(value));
const dotted = (key: string) => key.replace("-", ".");
const noData: ExpressionSpecification = ["<", ["get", "daily"], 0];
const radius: ExpressionSpecification = [
  "case",
  noData,
  3,
  ["max", 3, ["*", 0.13, ["sqrt", ["max", 0, ["get", "daily"]]]]],
];

export default function SubwayRidership({
  map,
  enabled,
  showCircles,
  region,
  month,
  route,
  dock,
  rankBody,
  onRankAvailable,
  theme,
  lines,
}: Props) {
  const [cache, setCache] = useState<Record<string, Ridership[]>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [attempt, setAttempt] = useState(0);
  const [picked, setPicked] = useState("");
  const [hovered, setHovered] = useState("");
  const [query, setQuery] = useState("");
  const [zoom, setZoom] = useState(() => map?.getZoom() ?? MIN_ZOOM);
  const [popupHost] = useState(() => document.createElement("div"));
  const metropolitan = region === "seoul";
  const files = publicFiles[region];
  const active = enabled && !!files;
  const data = cache[region];
  const error = errors[region];
  const monthLabel = month === null ? "" : formatMonth(month);
  const monthKey = monthLabel.replace(".", "-");
  const colors = new Map(lines.map(({ id, color }) => [id, color]));
  const routeLine = lines.find((line) => line.id === route);
  const visibleFeeds = data?.filter(
    (feed) => !route || feed.stations.some((item) => item.routes.includes(route)),
  );
  const visibleStations = visibleFeeds?.flatMap((feed) =>
    feed.stations.filter((item) => !route || item.routes.includes(route)),
  );
  const pickedStation = visibleStations?.find((item) => item.id === picked);
  const hoveredStation =
    hovered && showCircles && zoom >= MIN_ZOOM
      ? visibleStations?.find(
          (item) => item.id === hovered && (!metropolitan || item.months[monthKey]),
        )
      : undefined;
  const station = pickedStation ?? hoveredStation;
  const isPreview = !!station && !pickedStation;
  const stationBodyRef = useRef<HTMLDivElement>(null);
  useScrollFade(stationBodyRef, [station?.id, isPreview]);
  useEffect(() => {
    if (stationBodyRef.current) stationBodyRef.current.scrollTop = 0;
  }, [station?.id]);
  const stationFeed = visibleFeeds?.find((feed) => station && feed.stations.includes(station));
  const override = stationFeed?.sourceOverride;
  const sources = Object.entries(station?.sourceChanges ?? {});
  const sourceId = sources.findLast(([key]) => key <= monthKey)?.[1];
  const stationSource = sourceId
    ? stationFeed?.sources?.[sourceId]
    : override && monthKey >= override.from
      ? override
      : stationFeed;
  const totals = station?.months[monthKey];
  const stationMonths = station && Object.keys(station.months);
  const monthYear = monthKey.slice(0, 4);
  const year =
    stationMonths?.some((key) => key.startsWith(monthYear)) && monthYear
      ? monthYear
      : stationMonths?.at(-1)?.slice(0, 4);
  const lineColor = (item: Station) => colors.get(route || item.routes[0]);
  const ranked = (visibleStations ?? [])
    .filter((item) => item.months[monthKey])
    .map((item) => ({ item, value: daily(item.months[monthKey]) }))
    .sort((a, b) => b.value - a.value)
    .map((entry, index) => ({ ...entry, rank: index + 1 }));
  const q = query.trim();
  const listed = q ? ranked.filter(({ item }) => item.label.includes(q)) : ranked;
  const firstMonth = visibleFeeds?.map((feed) => feed.months[0]).sort()[0];
  const lastMonth = visibleFeeds
    ?.map((feed) => feed.months.at(-1) ?? "")
    .sort()
    .at(-1);
  const range = firstMonth && lastMonth ? `${dotted(firstMonth)} – ${dotted(lastMonth)}` : "";

  useEffect(() => {
    if (!active || !files || data) return;
    const controller = new AbortController();
    const load = (file: string) =>
      fetchJson<Ridership>(`/data/subway/${file}`, {
        signal: controller.signal,
        timeout: 15000,
        error: "승하차 자료를 불러오지 못했습니다.",
      });
    Promise.all(files.map(load))
      .then((result) => {
        if (!controller.signal.aborted) {
          setCache((current) => ({ ...current, [region]: result }));
          setErrors((current) => ({ ...current, [region]: "" }));
        }
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) {
          const message = reason instanceof Error ? reason.message : "승하차 조회 실패";
          setErrors((current) => ({ ...current, [region]: message }));
        }
      });
    return () => controller.abort();
  }, [active, data, files, region, attempt]);

  useEffect(() => {
    if (!map) return;
    const update = () => setZoom(map.getZoom());
    update();
    map.on("zoomend", update);
    return () => {
      map.off("zoomend", update);
    };
  }, [map]);

  const hasData = !!data;
  const offsets = metropolitan ? metropolitanShifts : stationShifts;
  useEffect(() => {
    if (!map || !active || !hasData) return;
    map.addSource(RIDERSHIP_SOURCE_ID, {
      type: "geojson",
      data: { type: "FeatureCollection", features: [] },
    });
    const layers = offsets.map(stationLayerId);
    const before = map.getStyle().layers.find((layer) => layer.type === "symbol")?.id;
    offsets.forEach((shift, index) =>
      map.addLayer(
        {
          id: layers[index],
          source: RIDERSHIP_SOURCE_ID,
          type: "circle",
          filter: ["==", ["get", "shift"], shift],
          minzoom: MIN_ZOOM,
          // 큰 원을 먼저(아래) 그려 작은 원이 가려지지 않게 합니다.
          layout: { "circle-sort-key": ["-", 0, ["get", "daily"]] },
          paint: {
            "circle-radius": radius,
            "circle-opacity": ["case", noData, 0.55, 0.38],
            "circle-stroke-opacity": ["case", noData, 0, 0.7],
            "circle-stroke-width": 1,
            "circle-translate": [shift, 0],
            "circle-translate-anchor": "viewport",
          },
        },
        before,
      ),
    );
    // 고른 역: 원 바깥 3px에 accent 고리. 원 자체 색은 바꾸지 않습니다.
    offsets.forEach((shift) =>
      map.addLayer(
        {
          id: `${RIDERSHIP_SOURCE_ID}-${shift}-selected`,
          source: RIDERSHIP_SOURCE_ID,
          type: "circle",
          filter: ["==", ["get", "stationId"], ""],
          minzoom: MIN_ZOOM,
          paint: {
            "circle-radius": ["+", radius, 3],
            "circle-opacity": 0,
            "circle-stroke-width": 2.5,
            "circle-translate": [shift, 0],
            "circle-translate-anchor": "viewport",
          },
        },
        before,
      ),
    );
    const click = (event: MapLayerMouseEvent) => {
      const id = event.features?.[0]?.properties?.stationId;
      if (typeof id === "string") {
        setHovered("");
        setPicked(id);
      }
    };
    const move = (event: MapLayerMouseEvent) => {
      if (isAnyPopupPinned()) {
        clearHover();
        return;
      }
      const id = event.features?.[0]?.properties?.stationId;
      setHovered(typeof id === "string" && !map.isMoving() ? id : "");
    };
    const clearHover = () => setHovered("");
    const closeStation = () => {
      clearHover();
      setPicked("");
    };
    const closeOnOutsideClick = (event: MouseEvent) => {
      if (!event.composedPath().includes(popupHost)) closeStation();
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeStation();
    };
    const enter = () => (map.getCanvas().style.cursor = "pointer");
    const leave = () => {
      map.getCanvas().style.cursor = "";
      clearHover();
    };
    map.on("click", layers, click);
    map.on("mousemove", layers, move);
    map.on("mouseenter", layers, enter);
    map.on("mouseleave", layers, leave);
    map.on("movestart", closeStation);
    // Dismiss the old popup before a click can select another station.
    document.addEventListener("click", closeOnOutsideClick, true);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      map.off("click", layers, click);
      map.off("mousemove", layers, move);
      map.off("mouseenter", layers, enter);
      map.off("mouseleave", layers, leave);
      map.off("movestart", closeStation);
      document.removeEventListener("click", closeOnOutsideClick, true);
      document.removeEventListener("keydown", closeOnEscape);
      leave();
      for (const shift of offsets) {
        for (const layer of [
          `${RIDERSHIP_SOURCE_ID}-${shift}-selected`,
          `${RIDERSHIP_SOURCE_ID}-${shift}`,
        ])
          if (map.getLayer(layer)) map.removeLayer(layer);
      }
      if (map.getSource(RIDERSHIP_SOURCE_ID)) map.removeSource(RIDERSHIP_SOURCE_ID);
    };
  }, [map, active, hasData, offsets, popupHost]);

  useEffect(() => {
    if (!map || !active || !hasData || !map.getSource(RIDERSHIP_SOURCE_ID)) return;
    const palette = MAP_PALETTE[theme];
    const fill: ExpressionSpecification = ["case", noData, palette.inkSubtleHex, ["get", "color"]];
    for (const shift of offsets) {
      const id = `${RIDERSHIP_SOURCE_ID}-${shift}`;
      map.setPaintProperty(id, "circle-color", fill);
      map.setPaintProperty(id, "circle-stroke-color", fill);
      map.setLayoutProperty(id, "visibility", showCircles ? "visible" : "none");
      map.setPaintProperty(`${id}-selected`, "circle-stroke-color", palette.accentHex);
      map.setLayoutProperty(`${id}-selected`, "visibility", showCircles ? "visible" : "none");
      map.setFilter(`${id}-selected`, [
        "all",
        ["==", ["get", "shift"], shift],
        ["==", ["get", "stationId"], station?.id ?? ""],
      ]);
    }
  }, [map, active, hasData, offsets, theme, showCircles, station]);

  useEffect(() => {
    if (!map || !active || !data) return;
    const palette = new Map(lines.map(({ id, color }) => [id, color]));
    const features: FeatureCollection<Point> = {
      type: "FeatureCollection",
      features: data
        .flatMap((feed) => feed.stations)
        .filter((item) => !route || item.routes.includes(route))
        .filter((item) => !metropolitan || item.months[monthKey])
        .map((item) => ({
          type: "Feature",
          geometry: { type: "Point", coordinates: item.coordinates },
          properties: {
            stationId: item.id,
            shift: route ? 0 : item.shift,
            color: palette.get(route || item.routes[0]) ?? "",
            daily: item.months[monthKey] ? daily(item.months[monthKey]) : -1,
          },
        })),
    };
    map.getSource<GeoJSONSource>(RIDERSHIP_SOURCE_ID)?.setData(features);
  }, [map, active, data, route, monthKey, lines, metropolitan]);

  useEffect(() => {
    if (!map || !active || !station) return;
    const popup = new Popup({
      offset: 16,
      maxWidth: "none",
      closeButton: false,
      closeOnClick: false,
      focusAfterOpen: !isPreview,
      className: isPreview
        ? `${styles["station-shell"]} ${styles["station-preview"]}`
        : styles["station-shell"],
    })
      .setLngLat(station.coordinates)
      .setDOMContent(popupHost)
      .addTo(map);
    const unstack = stackMapPanel(popup.getElement());
    return () => {
      unstack?.();
      popup.remove();
    };
  }, [map, active, station, popupHost, isPreview]);

  useEffect(
    () => (active && picked ? claimPinnedPopup(() => setPicked("")) : undefined),
    [active, picked],
  );

  useEffect(() => {
    onRankAvailable(active);
    return () => onRankAvailable(false);
  }, [active, onRankAvailable]);

  const pick = (item: Station) => {
    map?.easeTo({ center: item.coordinates, zoom: Math.max(map.getZoom(), 12), duration: 600 });
    setPicked(item.id);
  };

  if (!active) return null;

  const legendColor = routeLine?.color ?? "var(--ink-muted)";
  const R = radiusOf(LEGEND[LEGEND.length - 1]);
  const legend = (
    <div className={styles.sizes}>
      <svg
        viewBox={`0 -6 ${2 * R + 46} ${2 * R + 10}`}
        width={2 * R + 46}
        height={2 * R + 10}
        style={{ color: legendColor }}
        aria-hidden="true"
      >
        {[...LEGEND].reverse().map((value) => {
          const r = radiusOf(value);
          return (
            <circle
              key={value}
              className={styles["sizes-circle"]}
              cx={R + 1}
              cy={2 * R + 2 - r}
              r={r}
            />
          );
        })}
        {LEGEND.map((value) => {
          const y = 2 * R + 2 - 2 * radiusOf(value);
          return (
            <g key={value}>
              <line className={styles["sizes-leader"]} x1={R + 1} x2={2 * R + 10} y1={y} y2={y} />
              <text x={2 * R + 14} y={y + 3.5}>
                {value >= 10000 ? `${value / 10000}만` : `${value / 1000}천`}
              </text>
            </g>
          );
        })}
      </svg>
      <div className={styles["sizes-note"]}>
        <span>원 면적 = 하루 평균 하차 인원</span>
        {routeLine && (
          <span className={styles["line-chip"]}>
            <i style={{ backgroundColor: routeLine.color }} />
            {routeLine.name} · {ranked.length}개 역
          </span>
        )}
        <span className={styles["no-data"]}>
          <i />그 달 집계 없음
        </span>
      </div>
    </div>
  );

  const months = year
    ? Array.from({ length: 12 }, (_, index) => {
        const key = `${year}-${String(index + 1).padStart(2, "0")}`;
        const count = station?.months[key];
        return { key, value: count ? daily(count) : 0 };
      })
    : [];
  const peak = Math.max(1, ...months.map(({ value }) => value));
  const popupColor = station ? lineColor(station) : undefined;
  const popupLine = station && lines.find((line) => line.id === (route || station.routes[0]));

  return (
    <>
      {rankBody &&
        createPortal(
          <>
            <RankScope
              control={
                routeLine && (
                  <span className={styles["line-chip"]}>
                    <i style={{ backgroundColor: routeLine.color }} />
                    {routeLine.name}
                  </span>
                )
              }
            >
              <b>하루 평균 하차</b> · {monthLabel || "—"}
            </RankScope>
            {error ? (
              <RankHint role="alert">{error}</RankHint>
            ) : !data ? (
              <RankHint>승하차 자료를 불러오는 중…</RankHint>
            ) : !ranked.length ? (
              <RankHint>이 달은 승하차 자료가 없습니다{range && ` · ${range}`}</RankHint>
            ) : (
              <>
                <RankSearch
                  value={query}
                  onChange={setQuery}
                  placeholder={`${routeLine?.name ?? ""} 역 찾기`.trim()}
                />
                <RankRows label="하루 평균 하차 많은 역 · 누르면 그 역으로">
                  {listed.map(({ item, value, rank }) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        className="dn-item"
                        data-rank-row
                        aria-pressed={item.id === picked}
                        aria-label={`${rank}위 ${item.label}, 하루 평균 하차 ${number.format(value)}명`}
                        onClick={() => pick(item)}
                      >
                        <span className="no dn-num">{rank}</span>
                        <span className="nm">{item.label}</span>
                        <span className="v dn-num">{number.format(value)}</span>
                        <span className="bar" aria-hidden="true">
                          <i
                            style={{
                              width: `${(value / Math.max(1, ranked[0].value)) * 100}%`,
                              background: lineColor(item),
                              opacity: 0.75,
                            }}
                          />
                        </span>
                      </button>
                    </li>
                  ))}
                  {!listed.length && (
                    <li>
                      <RankHint>'{q}'에 맞는 역이 없습니다.</RankHint>
                    </li>
                  )}
                </RankRows>
              </>
            )}
            <RankFoot>
              <span>막대 = 하루 평균 하차 · 막대 색 = 노선</span>
              <span style={{ marginLeft: "auto" }}>누르면 그 역으로</span>
            </RankFoot>
          </>,
          rankBody,
        )}
      {dock &&
        createPortal(
          <section className={styles.ridership} aria-label="역별 승하차">
            {error ? (
              <div className={dockStyles["dock-error"]} role="alert">
                {error}
                <button
                  type="button"
                  onClick={() => {
                    setErrors((current) => ({ ...current, [region]: "" }));
                    setAttempt((value) => value + 1);
                  }}
                >
                  다시 시도
                </button>
              </div>
            ) : !data ? (
              <>
                <StatHead
                  title={showCircles ? "지하철 · 승하차" : "지하철 노선"}
                  when={<When label="재생 월" value={monthLabel || "—"} linked />}
                />
                <p className={dockStyles["dock-hint"]} role="status">
                  승하차 자료를 불러오는 중…
                </p>
              </>
            ) : !visibleStations?.length ? (
              <>
                <StatHead
                  title={showCircles ? "지하철 · 승하차" : "지하철 노선"}
                  when={<When label="재생 월" value={monthLabel || "—"} linked />}
                />
                <p className={dockStyles["dock-hint"]}>
                  이 노선에서 제공하는 승하차 자료가 없습니다.
                </p>
              </>
            ) : (
              <>
                <StatHead
                  title={showCircles ? "지하철 · 승하차" : "지하철 노선"}
                  when={<When label="재생 월" value={monthLabel || "—"} linked />}
                  details={
                    <div className={styles.source}>
                      {metropolitan ? (
                        <span>
                          역별 제공 기간과 출처는 역 상세에서 확인하세요.
                          {range && (
                            <span className={`${styles.range} dn-num`}>자료 기간 {range}</span>
                          )}
                        </span>
                      ) : (
                        <span>
                          출처{" "}
                          {visibleFeeds?.map((feed, index) => (
                            <span key={feed.source}>
                              {index > 0 && " · "}
                              <a href={feed.source} target="_blank" rel="noreferrer">
                                {feed.provider ?? "부산교통공사"}
                              </a>{" "}
                              {dotted(feed.months[0])} –{" "}
                              {dotted(
                                (feed.sourceOverride
                                  ? feed.months.findLast((key) => key < feed.sourceOverride!.from)
                                  : feed.months.at(-1)) ?? "",
                              )}
                              {feed.sourceOverride && (
                                <>
                                  {" · "}
                                  <a
                                    href={feed.sourceOverride.source}
                                    target="_blank"
                                    rel="noreferrer"
                                  >
                                    {feed.sourceOverride.provider}
                                  </a>{" "}
                                  {dotted(feed.sourceOverride.from)} –
                                </>
                              )}
                            </span>
                          ))}
                        </span>
                      )}
                    </div>
                  }
                />
                {legend}
                {ranked.length ? null : (
                  <p className="dn-note">선택한 달에는 승하차 자료가 없습니다.</p>
                )}
              </>
            )}
          </section>,
          dock,
        )}
      {station &&
        createPortal(
          <article
            className={`${styles.station} ${cardStyles.surface} dn-raised`}
            inert={isPreview}
            role={isPreview ? "tooltip" : undefined}
            aria-label={`${station.label} 승하차`}
            style={popupColor ? ({ "--line-color": popupColor } as CSSProperties) : undefined}
          >
            <div className={styles["station-top"]}>
              {popupLine && (
                <span className={styles["line-chip"]}>
                  <i style={{ backgroundColor: popupLine.color }} />
                  {popupLine.name}
                </span>
              )}
              <span className={`${styles.eyebrow} dn-num`}>{monthLabel}</span>
              <button
                type="button"
                className={`dn-iconbtn ${cardStyles.close}`}
                aria-label="역 상세 닫기"
                onClick={() => {
                  setHovered("");
                  setPicked("");
                }}
              >
                <X aria-hidden="true" />
              </button>
            </div>
            <div
              ref={stationBodyRef}
              className={`${styles["station-body"]} dn-scroll dn-scroll-fade`}
            >
              <h3 className={cardStyles.title}>{station.label}</h3>
              {totals ? (
                <>
                  <p>
                    하루 평균 <b className="dn-num">{number.format(daily(totals))}</b>명이 내립니다.
                  </p>
                  <dl className="dn-num">
                    <dt>승차</dt>
                    <dd>{number.format(totals[0])}</dd>
                    <dt>하차</dt>
                    <dd>{number.format(totals[1])}</dd>
                    <dt>일평균 하차</dt>
                    <dd>
                      <span className={styles["is-line"]}>{number.format(daily(totals))}</span>
                    </dd>
                    <dt>집계</dt>
                    <dd>{totals[2]}일</dd>
                  </dl>
                </>
              ) : (
                <p>이 달은 집계가 없습니다.</p>
              )}
              {months.length > 0 && (
                <>
                  <div
                    className={styles.months}
                    aria-label={`${year}년 월별 하루 평균 하차`}
                    role="img"
                  >
                    {months.map(({ key, value }) => (
                      <i
                        key={key}
                        className={key === monthKey ? styles["is-on"] : undefined}
                        style={{ height: `${(value / peak) * 100}%` }}
                        title={`${dotted(key)} · ${value ? `${number.format(value)}명` : "집계 없음"}`}
                      />
                    ))}
                  </div>
                  <div className={`${styles["months-at"]} dn-num`} aria-hidden="true">
                    {months.map(({ key }) => (
                      <span key={key} className={key === monthKey ? styles["is-on"] : undefined}>
                        {Number(key.slice(5))}
                      </span>
                    ))}
                  </div>
                </>
              )}
              {stationSource && (
                <a href={stationSource.source} target="_blank" rel="noreferrer">
                  원천 데이터 보기
                  <ExternalLink aria-hidden="true" />
                </a>
              )}
            </div>
          </article>,
          popupHost,
        )}
    </>
  );
}
