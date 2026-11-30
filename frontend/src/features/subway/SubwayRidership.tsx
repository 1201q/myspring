import { useEffect, useState } from "react";
import type { FeatureCollection, Point } from "geojson";
import { Popup } from "maplibre-gl";
import type { GeoJSONSource, Map as LibreMap, MapLayerMouseEvent } from "maplibre-gl";
import { createPortal } from "react-dom";
import { fetchJson } from "../../lib/fetchJson";
import { formatMonth } from "../playback/playbackSeries";
import styles from "./SubwayOverlay.module.css";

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
  region: string;
  month: number | null;
  route: string;
  dock: HTMLElement | null;
  lines: ReadonlyArray<{ id: string; color: string }>;
};

export const RIDERSHIP_SOURCE_ID = "subway-ridership";
const shifts = [0, -16, 16] as const;
const metropolitanShifts = [0, -16, 16, -32, 32] as const;
const number = new Intl.NumberFormat("ko-KR");
const daily = ([, alightings, days]: MonthlyCount) => Math.round(alightings / days);
const publicFiles: Record<string, string[] | undefined> = {
  seoul: ["seoul-ridership.json"],
  busan: ["busan-ridership.json", "busan-gimhae-ridership.json"],
  daegu: ["daegu-ridership.json"],
  daejeon: ["daejeon-ridership.json"],
  gwangju: ["gwangju-ridership.json"],
};
const localFiles: Record<string, string | undefined> = {
  busan: "donghae-ridership.local.json",
  daegu: "daegyeong-ridership.local.json",
  seoul: "seoul-ridership.local.json",
};

export default function SubwayRidership({
  map,
  enabled,
  region,
  month,
  route,
  dock,
  lines,
}: Props) {
  const [cache, setCache] = useState<Record<string, Ridership[]>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [attempt, setAttempt] = useState(0);
  const [picked, setPicked] = useState("");
  const [popupHost] = useState(() => document.createElement("div"));
  const metropolitan = region === "seoul";
  const files = publicFiles[region];
  const active = enabled && !!files;
  const data = cache[region];
  const error = errors[region];
  const monthKey = month === null ? "" : formatMonth(month).replace(".", "-");
  const visibleFeeds = data?.filter(
    (feed) => !route || feed.stations.some((item) => item.routes.includes(route)),
  );
  const visibleStations = visibleFeeds?.flatMap((feed) =>
    feed.stations.filter((item) => !route || item.routes.includes(route)),
  );
  const station = visibleStations?.find((item) => item.id === picked);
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
  const legendColor = lines.find((line) => line.id === route)?.color;

  useEffect(() => {
    if (!active || !files || data) return;
    const controller = new AbortController();
    const load = (file: string) =>
      fetchJson<Ridership>(`/data/subway/${file}`, {
        signal: controller.signal,
        timeout: 15000,
        error: "승하차 자료를 불러오지 못했습니다.",
      });
    const localFile = import.meta.env.DEV ? localFiles[region] : undefined;
    const local = localFile ? load(localFile).catch(() => null) : Promise.resolve(null);
    const feeds: Promise<(Ridership | null)[]> = metropolitan
      ? local.then((feed) => (feed ? [feed] : Promise.all(files.map(load))))
      : Promise.all([...files.map(load), local]);
    feeds
      .then((result) => {
        if (!controller.signal.aborted) {
          setCache((current) => ({ ...current, [region]: result.filter((feed) => feed !== null) }));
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
  }, [active, data, files, metropolitan, region, attempt]);

  const hasData = !!data;
  useEffect(() => {
    if (!map || !active || !hasData) return;
    map.addSource(RIDERSHIP_SOURCE_ID, {
      type: "geojson",
      data: { type: "FeatureCollection", features: [] },
    });
    const offsets = metropolitan ? metropolitanShifts : shifts;
    const layers = offsets.map((shift) => `${RIDERSHIP_SOURCE_ID}-${shift}`);
    const before = map.getStyle().layers.find((layer) => layer.type === "symbol")?.id;
    offsets.forEach((shift, index) =>
      map.addLayer(
        {
          id: layers[index],
          source: RIDERSHIP_SOURCE_ID,
          type: "circle",
          filter: ["==", ["get", "shift"], shift],
          minzoom: 9,
          paint: {
            "circle-radius": [
              "case",
              ["<", ["get", "daily"], 0],
              3,
              ["max", 3, ["*", 0.13, ["sqrt", ["max", 0, ["get", "daily"]]]]],
            ],
            "circle-color": ["case", ["<", ["get", "daily"], 0], "#77848a", ["get", "color"]],
            "circle-opacity": 0.38,
            "circle-stroke-opacity": 0.62,
            "circle-stroke-color": [
              "case",
              ["<", ["get", "daily"], 0],
              "#77848a",
              ["get", "color"],
            ],
            "circle-stroke-width": 1,
            "circle-translate": [shift, 0],
            "circle-translate-anchor": "viewport",
          },
        },
        before,
      ),
    );
    const click = (event: MapLayerMouseEvent) => {
      const id = event.features?.[0]?.properties?.stationId;
      if (typeof id === "string") setPicked(id);
    };
    map.on("click", layers, click);
    return () => {
      map.off("click", layers, click);
      for (const layer of layers) if (map.getLayer(layer)) map.removeLayer(layer);
      if (map.getSource(RIDERSHIP_SOURCE_ID)) map.removeSource(RIDERSHIP_SOURCE_ID);
    };
  }, [map, active, hasData, metropolitan]);

  useEffect(() => {
    if (!map || !active || !data) return;
    const colors = new Map(lines.map(({ id, color }) => [id, color]));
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
            color: colors.get(route || item.routes[0]) ?? "#77848a",
            daily: item.months[monthKey] ? daily(item.months[monthKey]) : -1,
          },
        })),
    };
    map.getSource<GeoJSONSource>(RIDERSHIP_SOURCE_ID)?.setData(features);
  }, [map, active, data, route, monthKey, lines, metropolitan]);

  useEffect(() => {
    if (!map || !active || !station) return;
    const popup = new Popup({ offset: 14, maxWidth: "300px", closeOnClick: false })
      .setLngLat(station.coordinates)
      .setDOMContent(popupHost)
      .addTo(map);
    const close = () => setPicked("");
    popup.on("close", close);
    return () => {
      popup.off("close", close);
      popup.remove();
    };
  }, [map, active, station, popupHost]);

  if (!active) return null;
  return (
    <>
      {dock &&
        createPortal(
          <section className={styles.ridership} aria-label="역별 승하차">
            <strong>역별 승하차</strong>
            {error ? (
              <p role="alert">
                {error}{" "}
                <button
                  type="button"
                  onClick={() => {
                    setErrors((current) => ({ ...current, [region]: "" }));
                    setAttempt((value) => value + 1);
                  }}
                >
                  다시 시도
                </button>
              </p>
            ) : visibleStations?.length ? (
              <>
                <p>
                  {visibleStations.some((item) => item.months[monthKey])
                    ? `${monthKey} · 원 면적은 하루 평균 하차에 비례`
                    : "선택한 달의 자료가 없습니다."}
                </p>
                <div className={styles["ridership-legend"]} aria-label="하루 평균 하차 범례">
                  {[1000, 10000, 30000].map((value) => (
                    <span key={value}>
                      <i
                        style={{
                          width: 0.26 * Math.sqrt(value),
                          height: 0.26 * Math.sqrt(value),
                          backgroundColor: legendColor,
                        }}
                      />
                      {number.format(value)}명
                    </span>
                  ))}
                </div>
                <label>
                  역 선택{" "}
                  <select
                    value={station?.id ?? ""}
                    onChange={(event) => setPicked(event.target.value)}
                  >
                    <option value="">역을 고르세요</option>
                    {visibleStations.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </label>
                {metropolitan && <p>역별 제공 기간과 출처는 역 상세에서 확인할 수 있습니다.</p>}
                {!metropolitan &&
                  visibleFeeds?.map((feed) => (
                    <p key={feed.source}>
                      <a href={feed.source} target="_blank" rel="noreferrer">
                        {feed.provider ?? "부산교통공사"}
                      </a>{" "}
                      · {feed.months[0]}~
                      {feed.sourceOverride
                        ? feed.months.findLast((key) => key < feed.sourceOverride!.from)
                        : feed.months.at(-1)}
                      {feed.sourceOverride && (
                        <>
                          <br />
                          <a href={feed.sourceOverride.source} target="_blank" rel="noreferrer">
                            {feed.sourceOverride.provider}
                          </a>{" "}
                          · {feed.sourceOverride.from}~
                        </>
                      )}
                    </p>
                  ))}
              </>
            ) : data ? (
              <p>이 노선에서 제공하는 승하차 자료가 없습니다.</p>
            ) : (
              <p role="status">승하차 자료를 불러오는 중…</p>
            )}
          </section>,
          dock,
        )}
      {station &&
        createPortal(
          <div className={styles["ridership-popup"]}>
            <strong>
              {station.label} · {monthKey || "선택 월 없음"}
            </strong>
            {totals ? (
              <>
                <p>
                  승차 {number.format(totals[0])}명 · 하차 {number.format(totals[1])}명
                </p>
                <p>
                  일평균 하차 {number.format(daily(totals))}명 · {totals[2]}일 집계
                </p>
                {stationSource && (
                  <p>
                    <a href={stationSource.source} target="_blank" rel="noreferrer">
                      {stationSource.provider ?? "부산교통공사"}
                    </a>
                  </p>
                )}
              </>
            ) : (
              <p>해당 월 자료 없음</p>
            )}
            <details>
              <summary>{year}년 월별 승하차</summary>
              <table>
                <thead>
                  <tr>
                    <th scope="col">월</th>
                    <th scope="col">승차</th>
                    <th scope="col">하차</th>
                    <th scope="col">집계 일수</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(station.months)
                    .filter(([key]) => key.slice(0, 4) === year)
                    .map(([key, [on, off, days]]) => (
                      <tr key={key}>
                        <th scope="row">{key.slice(5)}월</th>
                        <td>{number.format(on)}</td>
                        <td>{number.format(off)}</td>
                        <td>{days}일</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </details>
          </div>,
          popupHost,
        )}
    </>
  );
}
