import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { FeatureCollection, MultiPolygon, Polygon } from "geojson";
import type { Map as LibreMap, MapLayerMouseEvent } from "maplibre-gl";
import { fetchJson } from "../../lib/fetchJson";
import { formatCount, formatDelta } from "../../lib/format";
import { isFeatureCollection, polygonsOf, ringBounds } from "../../lib/geo";
import { areaFillAnchor, MAP_PALETTE, rgb, type Theme } from "../../lib/theme";
import { ClassLegend, Note, Segmented, Source, StatHead } from "../../ui/StatParts";
import parts from "../../ui/StatParts.module.css";
import Toast from "../../ui/Toast";
import styles from "./CommercialRentOverlay.module.css";

const SOURCE = "national-commercial-rent";
export const COMMERCIAL_RENT_FILL = "national-commercial-rent-fill";
const BORDER = "national-commercial-rent-border";
const SELECTED = "national-commercial-rent-selected";
const TABLE_ROOT = "https://www.reb.or.kr/r-one/portal/stat/easyStatPage/";
const TYPES = [
  { value: "complex", label: "집합상가" },
  { value: "small", label: "소규모상가" },
  { value: "large", label: "중대형상가" },
] as const;
const PERIODS = [
  {
    start: [2019, 1], end: [2019, 4],
    rent: { complex: "A_2024_00268", small: "A_2024_00267", large: "A_2024_00266" },
    vacancy: { complex: null, small: "A_2024_00246", large: "A_2024_00245" },
  },
  {
    start: [2020, 1], end: [2020, 4],
    rent: { complex: "A_2024_00272", small: "A_2024_00271", large: "A_2024_00270" },
    vacancy: { complex: null, small: "A_2024_00249", large: "A_2024_00248" },
  },
  {
    start: [2021, 1], end: [2021, 4],
    rent: { complex: "A_2024_00276", small: "A_2024_00275", large: "A_2024_00274" },
    vacancy: { complex: null, small: "A_2024_00252", large: "A_2024_00251" },
  },
  {
    start: [2022, 1], end: [2024, 2],
    rent: { complex: "A_2024_00280", small: "A_2024_00279", large: "A_2024_00278" },
    vacancy: { complex: "A_2024_00256", small: "A_2024_00255", large: "A_2024_00254" },
  },
  {
    start: [2024, 3], end: [2026, 2],
    rent: { complex: "T244913134948657", small: "T248223134698125", large: "T244363134858603" },
    vacancy: { complex: "T243283134931290", small: "T241833134686576", large: "T249633134845544" },
  },
] as const;
const QUARTERS = PERIODS.flatMap((period) => {
  const [startYear, startQuarter] = period.start;
  const [endYear, endQuarter] = period.end;
  const length = (endYear - startYear) * 4 + endQuarter - startQuarter + 1;
  return Array.from({ length }, (_, index) => {
    const offset = startQuarter - 1 + index;
    const year = startYear + Math.floor(offset / 4);
    const number = (offset % 4) + 1;
    return { id: `${year}q${number}` as const, label: `${year}년 ${number}분기`, period };
  });
});
const METRICS = {
  rent: { label: "임대료", breaks: [0, 15, 25, 40, 70, 300], unit: "천원/㎡·월", scale: 1000 },
  vacancy: { label: "공실률", breaks: [0, 5, 10, 15, 25, 100], unit: "%", scale: 10 },
};
const METRIC_OPTIONS = [
  { value: "rent", label: METRICS.rent.label },
  { value: "vacancy", label: METRICS.vacancy.label },
] as const;

type Kind = (typeof TYPES)[number]["value"];
type Metric = keyof typeof METRICS;
type Quarter = (typeof QUARTERS)[number]["id"];
type RentKey = `${Kind}_${Quarter}`;
type StatKey = RentKey | `vacancy_${RentKey}`;
type Market = { name: string; region: string } & Partial<Record<StatKey, number | null>>;
const statKey = (metric: Metric, kind: Kind, quarter: Quarter): StatKey =>
  metric === "vacancy" ? `vacancy_${kind}_${quarter}` : `${kind}_${quarter}`;

function displayStat(metric: Metric, value: number, delta = false) {
  if (metric === "rent") return delta ? formatDelta(value) : formatCount(value);
  const sign = delta && value > 0 ? "+" : "";
  return `${sign}${(value / METRICS.vacancy.scale).toFixed(1)}%${delta ? "p" : ""}`;
}
type Markets = FeatureCollection<Polygon | MultiPolygon, Market> & {
  bbox: [number, number, number, number];
};
type Props = {
  map: LibreMap | null;
  dock: HTMLDivElement | null;
  theme: Theme;
  onMarketSelect: () => void;
};

export default function CommercialRentOverlay({ map, dock, theme, onMarketSelect }: Props) {
  const [metric, setMetric] = useState<Metric>("rent");
  const [kind, setKind] = useState<Kind>("complex");
  const [quarterIndex, setQuarterIndex] = useState(QUARTERS.length - 1);
  const [selected, setSelected] = useState("");
  const [datasets, setDatasets] = useState<Partial<Record<string, Markets>>>({});
  const [attempt, setAttempt] = useState(0);
  const [failedRequest, setFailedRequest] = useState("");
  const palette = MAP_PALETTE[theme];
  const measure = METRICS[metric];
  const activeType = TYPES.find(({ value }) => value === kind) ?? TYPES[0];
  const quarter = QUARTERS[quarterIndex];
  const { period } = quarter;
  const [startYear, startQuarter] = period.start;
  const [endYear, endQuarter] = period.end;
  const previousQuarter = QUARTERS[quarterIndex - 1];
  const previous = previousQuarter?.period === period ? previousQuarter : undefined;
  const boundaryChanged = previousQuarter !== undefined && previous === undefined;
  const collective2020 = startYear === 2020 && kind === "complex";
  const boundaryYear = collective2020 ? 2019 : startYear;
  const datasetKey = `${startYear}q${startQuarter}-${endYear}q${endQuarter}${collective2020 ? "-complex" : ""}`;
  const activeKey = statKey(metric, kind, quarter.id);
  const table = period[metric][kind];
  const noCollectiveVacancy = metric === "vacancy" && kind === "complex" &&
    (startYear < 2022 || /^2022q[1-3]$/.test(quarter.id));
  const markets = datasets[datasetKey];
  const request = `${datasetKey}/${attempt}`;
  const market = markets?.features.find(({ properties }) => properties.name === selected)?.properties;
  const colors = palette.stat.map(rgb);
  const marketGroups = useMemo(() => {
    const byRegion = new Map<string, string[]>();
    for (const { properties: { region, name } } of markets?.features ?? []) {
      const names = byRegion.get(region);
      if (names) names.push(name);
      else byRegion.set(region, [name]);
    }
    return [...byRegion].sort(([a], [b]) => a.localeCompare(b, "ko"));
  }, [markets]);

  useEffect(() => {
    if (markets) return;
    const controller = new AbortController();
    const quarters = QUARTERS.filter((entry) => entry.period === period);
    const keys = METRIC_OPTIONS.flatMap((measure) =>
      TYPES.flatMap(({ value }) => quarters.map(({ id }) => statKey(measure.value, value, id))),
    );
    async function loadMarkets() {
      try {
        const data = await fetchJson<Markets>(`/data/national-commercial-rents-${datasetKey}.geojson`, {
          signal: controller.signal,
          timeout: 10000,
          error: "상권 통계를 불러오지 못했습니다.",
        });
        if (!isFeatureCollection(data, ["Polygon", "MultiPolygon"], (p) =>
          !!p && typeof p.name === "string" && typeof p.region === "string" &&
          keys.every((key) => p[key] === null || Number.isFinite(p[key])),
        ) || data.bbox?.length !== 4 || !data.bbox.every(Number.isFinite)) {
          throw new Error("상권 통계 자료 형식이 올바르지 않습니다.");
        }
        if (!controller.signal.aborted) {
          data.features.sort((a, b) => a.properties.name.localeCompare(b.properties.name, "ko"));
          setDatasets((loaded) => ({ ...loaded, [datasetKey]: data }));
        }
      } catch {
        if (!controller.signal.aborted) setFailedRequest(request);
      }
    }
    void loadMarkets();
    return () => controller.abort();
  }, [datasetKey, markets, period, request]);

  useEffect(() => {
    if (!map || !markets) return;
    const anchor = areaFillAnchor(map.getStyle().layers);
    map.addSource(SOURCE, {
      type: "geojson",
      data: markets,
      attribution: '상가 임대동향: <a href="https://www.reb.or.kr/r-one/portal/gis/rcsGisViewerPage.do" target="_blank" rel="noreferrer">한국부동산원 R-ONE</a>',
    });
    map.addLayer({
      id: COMMERCIAL_RENT_FILL, type: "fill", source: SOURCE,
      paint: { "fill-opacity": 0.78 },
    }, anchor);
    map.addLayer({
      id: BORDER, type: "line", source: SOURCE,
      paint: { "line-width": 1, "line-opacity": 0.74 },
    }, anchor);
    map.addLayer({
      id: SELECTED, type: "line", source: SOURCE,
      filter: ["==", ["get", "name"], ""],
      paint: { "line-width": 2.5 },
    }, anchor);
    const chooseMarket = (event: MapLayerMouseEvent) => {
      const name: unknown = event.features?.[0]?.properties.name;
      if (typeof name === "string") {
        setSelected(name);
        onMarketSelect();
      }
    };
    map.on("click", COMMERCIAL_RENT_FILL, chooseMarket);
    return () => {
      map.off("click", COMMERCIAL_RENT_FILL, chooseMarket);
      for (const layer of [SELECTED, BORDER, COMMERCIAL_RENT_FILL]) {
        if (map.getLayer(layer)) map.removeLayer(layer);
      }
      if (map.getSource(SOURCE)) map.removeSource(SOURCE);
    };
  }, [map, markets, onMarketSelect]);

  useEffect(() => {
    if (!map?.getLayer(COMMERCIAL_RENT_FILL)) return;
    const [lowest, low, middle, high, highest] = palette.stat.map(rgb);
    const [, b1, b2, b3, b4] = measure.breaks.map((value) => value * measure.scale);
    map.setPaintProperty(COMMERCIAL_RENT_FILL, "fill-color", [
      "case",
      ["==", ["get", activeKey], null],
      palette.inkSubtleHex,
      ["step", ["number", ["get", activeKey], 0], lowest, b1, low, b2, middle, b3, high, b4, highest],
    ]);
    map.setPaintProperty(BORDER, "line-color", palette.inkMutedHex);
    map.setPaintProperty(SELECTED, "line-color", palette.accentHex);
  }, [activeKey, map, markets, measure, palette]);

  useEffect(() => {
    if (map?.getLayer(SELECTED)) map.setFilter(SELECTED, ["==", ["get", "name"], selected]);
  }, [map, markets, selected]);

  if (!dock) return null;
  return createPortal(
    <div className={parts.stack}>
      <StatHead title={`전국 상권별 ${measure.label}`} />
      <Segmented<Metric> label="지표" options={[...METRIC_OPTIONS]} value={metric} onChange={setMetric} />
      <label className={styles.field}>
        분기
        <select value={quarterIndex} onChange={(event) => setQuarterIndex(Number(event.target.value))}>
          {QUARTERS.map(({ id, label }, index) => (
            <option key={id} value={index}>{label}</option>
          ))}
        </select>
      </label>
      <Segmented<Kind> label="상가 유형" options={[...TYPES]} value={kind} onChange={setKind} />
      {!markets && failedRequest !== request && <p role="status">상권 통계를 불러오는 중…</p>}
      {!markets && failedRequest === request && (
        <Toast onRetry={() => setAttempt((value) => value + 1)}>상권 통계를 불러오지 못했어요.</Toast>
      )}
      {markets && (
        <>
          <ClassLegend label={`상가 ${measure.label}`} colors={colors} breaks={measure.breaks.map(String)} unit={measure.unit} empty="회색 · 미공표" />
          {noCollectiveVacancy && <Note>집합상가 공실률은 2022년 4분기부터 공표됩니다.</Note>}
          <div className={parts.zoom}>
            <span>전국 조사 상권 {markets.features.length}곳</span>
            <button
              type="button"
              disabled={!map}
              onClick={() => map?.fitBounds(markets.bbox, {
                padding: { top: 48, right: 32, bottom: 112, left: 32 },
              })}
            >
              전국 보기
            </button>
          </div>
          <label className={styles.field}>
            상권
            <select
              value={market?.name ?? ""}
              onChange={(event) => {
                const name = event.target.value;
                setSelected(name);
                const feature = markets.features.find(({ properties }) => properties.name === name);
                if (feature && map) {
                  const bounds = ringBounds(polygonsOf(feature.geometry).map(([shell]) => shell));
                  map.fitBounds(bounds, { padding: 56, maxZoom: 14 });
                }
              }}
            >
              <option value="">상권 선택</option>
              {marketGroups.map(([region, names]) => (
                <optgroup key={region} label={region}>
                  {names.map((name) => <option key={name} value={name}>{name}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
          {market && (
            <table className={styles.rents} aria-label={`${market.name} ${quarter.label} 유형별 ${measure.label}`}>
              <thead>
                <tr>
                  <th scope="col">유형</th>
                  <th scope="col">{metric === "vacancy" ? "공실률" : "월 원/㎡"}</th>
                  {previous && <th scope="col" title={previous.label}>전 분기 대비</th>}
                </tr>
              </thead>
              <tbody>
                {TYPES.map(({ value, label }) => {
                  const current = market[statKey(metric, value, quarter.id)] ?? null;
                  const prior = previous ? market[statKey(metric, value, previous.id)] ?? null : null;
                  return (
                    <tr key={value}>
                      <th scope="row">{label}</th>
                      <td className="dn-num">{current === null ? "미공표" : displayStat(metric, current)}</td>
                      {previous && (
                        <td className="dn-num">
                          {current === null || prior === null ? (
                            <span aria-label="비교 자료 없음" title="비교 자료 없음">—</span>
                          ) : displayStat(metric, current - prior, true)}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </>
      )}
      <Note>
        {startYear === 2020
          ? "2020년 일반상가는 2020년 구획, 집합상가는 2019년 구획을 적용합니다."
          : `${boundaryYear}년 상권 구획을 적용합니다.`}
        {boundaryChanged && " 조사 개편에 따라 전 분기 비교를 생략합니다."}
      </Note>
      {table && <Source label={`한국부동산원 R-ONE · ${activeType.label}`} href={`${TABLE_ROOT}${table}.do`} />}
    </div>,
    dock,
  );
}
