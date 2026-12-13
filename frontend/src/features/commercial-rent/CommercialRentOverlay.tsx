import { Fragment, useEffect, useMemo, useState } from "react";
import { Store } from "lucide-react";
import { createPortal } from "react-dom";
import type { FeatureCollection, MultiPolygon, Polygon } from "geojson";
import type { Map as LibreMap, MapLayerMouseEvent } from "maplibre-gl";
import { fetchJson } from "../../lib/fetchJson";
import { formatCount, formatDelta } from "../../lib/format";
import { isFeatureCollection, polygonsOf, ringBounds } from "../../lib/geo";
import { areaFillAnchor, MAP_PALETTE, rgb, type Theme } from "../../lib/theme";
import { ClassLegend, Note, Source, StatHead, When } from "../../ui/StatParts";
import { Select, Stepper, Strip, Trend } from "../../ui/parts";
import MapCard from "../../ui/MapCard";
import type { CardPoint } from "../../ui/MapCard";
import cardStyles from "../../ui/MapCard.module.css";
import dockStyles from "../../ui/DockContent.module.css";
import { RankFoot, RankHint, RankRows, RankScope, RankSearch } from "../../ui/RankList";
import parts from "../../ui/StatParts.module.css";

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
    start: [2019, 1],
    end: [2019, 4],
    rent: { complex: "A_2024_00268", small: "A_2024_00267", large: "A_2024_00266" },
    vacancy: { complex: null, small: "A_2024_00246", large: "A_2024_00245" },
  },
  {
    start: [2020, 1],
    end: [2020, 4],
    rent: { complex: "A_2024_00272", small: "A_2024_00271", large: "A_2024_00270" },
    vacancy: { complex: null, small: "A_2024_00249", large: "A_2024_00248" },
  },
  {
    start: [2021, 1],
    end: [2021, 4],
    rent: { complex: "A_2024_00276", small: "A_2024_00275", large: "A_2024_00274" },
    vacancy: { complex: null, small: "A_2024_00252", large: "A_2024_00251" },
  },
  {
    start: [2022, 1],
    end: [2024, 2],
    rent: { complex: "A_2024_00280", small: "A_2024_00279", large: "A_2024_00278" },
    vacancy: { complex: "A_2024_00256", small: "A_2024_00255", large: "A_2024_00254" },
  },
  {
    start: [2024, 3],
    end: [2026, 2],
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
  /** 순위 패널 '상권' 탭 본문. */
  rankBody: HTMLDivElement | null;
};
type CardState = { name: string; point: CardPoint; pinned: boolean };

export default function CommercialRentOverlay({ map, dock, theme, rankBody }: Props) {
  const [metric, setMetric] = useState<Metric>("rent");
  const [kind, setKind] = useState<Kind>("complex");
  const [quarterIndex, setQuarterIndex] = useState(QUARTERS.length - 1);
  const [card, setCard] = useState<CardState | null>(null);
  const [query, setQuery] = useState("");
  const selected = card?.pinned ? card.name : "";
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
  const noCollectiveVacancy =
    metric === "vacancy" &&
    kind === "complex" &&
    (startYear < 2022 || /^2022q[1-3]$/.test(quarter.id));
  const markets = datasets[datasetKey];
  const request = `${datasetKey}/${attempt}`;
  const cardMarket = card
    ? markets?.features.find(({ properties }) => properties.name === card.name)?.properties
    : undefined;
  const colors = palette.stat.map(rgb);
  // 순위 패널: 지금 지표·유형·분기 값이 높은 순. 미공표는 뺍니다.
  const ranked = useMemo(
    () =>
      (markets?.features ?? [])
        .map(({ properties }) => ({ market: properties, value: properties[activeKey] ?? null }))
        .filter((entry): entry is { market: Market; value: number } => entry.value !== null)
        .sort((a, b) => b.value - a.value),
    [markets, activeKey],
  );

  useEffect(() => {
    if (markets) return;
    const controller = new AbortController();
    const quarters = QUARTERS.filter((entry) => entry.period === period);
    const keys = METRIC_OPTIONS.flatMap((measure) =>
      TYPES.flatMap(({ value }) => quarters.map(({ id }) => statKey(measure.value, value, id))),
    );
    async function loadMarkets() {
      try {
        const data = await fetchJson<Markets>(
          `/data/national-commercial-rents-${datasetKey}.geojson`,
          {
            signal: controller.signal,
            timeout: 10000,
            error: "상권 통계를 불러오지 못했습니다.",
          },
        );
        if (
          !isFeatureCollection(
            data,
            ["Polygon", "MultiPolygon"],
            (p) =>
              !!p &&
              typeof p.name === "string" &&
              typeof p.region === "string" &&
              keys.every((key) => p[key] === null || Number.isFinite(p[key])),
          ) ||
          data.bbox?.length !== 4 ||
          !data.bbox.every(Number.isFinite)
        ) {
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
      attribution:
        '상가 임대동향: <a href="https://www.reb.or.kr/r-one/portal/gis/rcsGisViewerPage.do" target="_blank" rel="noreferrer">한국부동산원 R-ONE</a>',
    });
    map.addLayer(
      {
        id: COMMERCIAL_RENT_FILL,
        type: "fill",
        source: SOURCE,
        paint: { "fill-opacity": 0.78 },
      },
      anchor,
    );
    map.addLayer(
      {
        id: BORDER,
        type: "line",
        source: SOURCE,
        paint: { "line-width": 1, "line-opacity": 0.74 },
      },
      anchor,
    );
    map.addLayer(
      {
        id: SELECTED,
        type: "line",
        source: SOURCE,
        filter: ["==", ["get", "name"], ""],
        paint: { "line-width": 2.5 },
      },
      anchor,
    );
    const at = (event: MapLayerMouseEvent, pinned: boolean) => {
      const name: unknown = event.features?.[0]?.properties.name;
      if (typeof name === "string")
        setCard((current) =>
          current?.pinned && !pinned
            ? current
            : { name, point: { x: event.point.x, y: event.point.y }, pinned },
        );
    };
    const pin = (event: MapLayerMouseEvent) => at(event, true);
    const hover = (event: MapLayerMouseEvent) => at(event, false);
    const leave = () => setCard((current) => (current?.pinned ? current : null));
    const moved = () => setCard((current) => (current?.pinned ? null : current));
    map.on("click", COMMERCIAL_RENT_FILL, pin);
    map.on("mousemove", COMMERCIAL_RENT_FILL, hover);
    map.on("mouseleave", COMMERCIAL_RENT_FILL, leave);
    map.on("movestart", moved);
    return () => {
      map.off("click", COMMERCIAL_RENT_FILL, pin);
      map.off("mousemove", COMMERCIAL_RENT_FILL, hover);
      map.off("mouseleave", COMMERCIAL_RENT_FILL, leave);
      map.off("movestart", moved);
      for (const layer of [SELECTED, BORDER, COMMERCIAL_RENT_FILL]) {
        if (map.getLayer(layer)) map.removeLayer(layer);
      }
      if (map.getSource(SOURCE)) map.removeSource(SOURCE);
    };
  }, [map, markets]);

  useEffect(() => {
    if (!map?.getLayer(COMMERCIAL_RENT_FILL)) return;
    const [lowest, low, middle, high, highest] = palette.stat.map(rgb);
    const [, b1, b2, b3, b4] = measure.breaks.map((value) => value * measure.scale);
    map.setPaintProperty(COMMERCIAL_RENT_FILL, "fill-color", [
      "case",
      ["==", ["get", activeKey], null],
      palette.inkSubtleHex,
      [
        "step",
        ["number", ["get", activeKey], 0],
        lowest,
        b1,
        low,
        b2,
        middle,
        b3,
        high,
        b4,
        highest,
      ],
    ]);
    map.setPaintProperty(BORDER, "line-color", palette.inkMutedHex);
    map.setPaintProperty(SELECTED, "line-color", palette.accentHex);
  }, [activeKey, map, markets, measure, palette]);

  useEffect(() => {
    if (map?.getLayer(SELECTED)) map.setFilter(SELECTED, ["==", ["get", "name"], selected]);
  }, [map, markets, selected]);

  const periodQuarters = QUARTERS.filter((entry) => entry.period === period);
  const failed = !markets && failedRequest === request;
  const pick = (target: Market) => {
    const feature = markets?.features.find(({ properties }) => properties.name === target.name);
    if (!feature || !map) return;
    const [west, south, east, north] = ringBounds(
      polygonsOf(feature.geometry).map(([shell]) => shell),
    );
    setCard(null);
    map.once("moveend", () => {
      const center = map.project([(west + east) / 2, (south + north) / 2]);
      setCard({ name: target.name, point: { x: center.x, y: center.y }, pinned: true });
    });
    map.fitBounds(
      [
        [west, south],
        [east, north],
      ],
      { padding: 160, maxZoom: 14, duration: 500 },
    );
  };
  const q = query.trim();
  const listed = q
    ? ranked.filter(({ market }) => market.name.includes(q) || market.region.includes(q))
    : ranked;
  const top = ranked[0]?.value ?? 1;
  const value = cardMarket ? (cardMarket[activeKey] ?? null) : null;
  const prior =
    cardMarket && previous ? (cardMarket[statKey(metric, kind, previous.id)] ?? null) : null;
  const at =
    value === null
      ? null
      : (Math.max(
          0,
          measure.breaks.findLastIndex((edge) => value / measure.scale >= edge),
        ) /
          (measure.breaks.length - 1)) *
        100;
  return (
    <>
      {dock &&
        createPortal(
          <div className={parts.stack}>
            <StatHead
              title={`상가 ${measure.label}`}
              when={
                <When label="조사" value={quarter.label.replace("년 ", ".").replace("분기", "Q")} />
              }
            />
            <div className={parts.ctl}>
              <div className="dn-seg" role="group" aria-label="지표">
                {METRIC_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={option.value === metric}
                    onClick={() => setMetric(option.value)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
              <Stepper
                label="분기"
                value={quarter.label.replace("년 ", ".").replace("분기", "Q")}
                onPrev={quarterIndex > 0 ? () => setQuarterIndex(quarterIndex - 1) : undefined}
                onNext={
                  quarterIndex < QUARTERS.length - 1
                    ? () => setQuarterIndex(quarterIndex + 1)
                    : undefined
                }
              />
              <Select<Kind>
                label="상가 유형"
                prefix="유형"
                options={TYPES.map(({ value, label }) => ({ value, label }))}
                value={kind}
                onChange={setKind}
              />
            </div>
            {!markets && !failed && <p role="status">상권 통계를 불러오는 중…</p>}
            {failed && (
              <div className={dockStyles["dock-error"]} role="alert">
                상권 통계를 불러오지 못했습니다.
                <button type="button" onClick={() => setAttempt((value) => value + 1)}>
                  다시 시도
                </button>
              </div>
            )}
            {markets && (
              <>
                <ClassLegend
                  label={`상가 ${measure.label}`}
                  colors={colors}
                  breaks={measure.breaks.map(String)}
                  unit={measure.unit}
                  empty="회색 · 미공표"
                />
                {noCollectiveVacancy && <Note>집합상가 공실률은 2022년 4분기부터 공표됩니다.</Note>}
                <div className={parts.zoom}>
                  <span>
                    전국 조사 상권 {markets.features.length}곳 · 가리키면 값, 누르면 유형별
                  </span>
                  <button
                    type="button"
                    disabled={!map}
                    onClick={() =>
                      map?.fitBounds(markets.bbox, {
                        padding: { top: 48, right: 32, bottom: 112, left: 32 },
                      })
                    }
                  >
                    전국 보기
                  </button>
                </div>
              </>
            )}
            <Note>
              {startYear === 2020
                ? "2020년 일반상가는 2020년 구획, 집합상가는 2019년 구획을 적용합니다."
                : `${boundaryYear}년 상권 구획을 적용합니다.`}
              {boundaryChanged && " 조사 개편에 따라 전 분기 비교를 생략합니다."}
            </Note>
            {table && (
              <Source
                label={`한국부동산원 R-ONE · ${activeType.label}`}
                href={`${TABLE_ROOT}${table}.do`}
              />
            )}
          </div>,
          dock,
        )}
      {rankBody &&
        createPortal(
          <>
            <RankScope>
              <b>{measure.label} 높은 순</b> · {activeType.label} · {quarter.label}
            </RankScope>
            {!markets ? (
              <RankHint role={failed ? "alert" : "status"}>
                {failed ? "상권 통계를 불러오지 못했습니다." : "상권 통계를 불러오는 중…"}
              </RankHint>
            ) : (
              <>
                <RankSearch value={query} onChange={setQuery} placeholder="상권·시도 찾기" />
                <RankRows label={`${measure.label} 높은 상권 · 누르면 그 상권으로`}>
                  {listed.map(({ market, value }) => {
                    const rank = ranked.findIndex((entry) => entry.market === market) + 1;
                    return (
                      <li key={market.name}>
                        <button
                          type="button"
                          className="dn-item"
                          data-rank-row
                          aria-pressed={market.name === selected}
                          aria-label={`${rank}위 ${market.name} ${market.region}, ${measure.label} ${displayStat(metric, value)}`}
                          onClick={() => pick(market)}
                        >
                          <span className="no dn-num">{rank}</span>
                          <span className="nm">
                            {market.name}
                            <small>{market.region}</small>
                          </span>
                          <span className="v dn-num">{displayStat(metric, value)}</span>
                          <span className="bar" aria-hidden="true">
                            <i
                              style={{
                                width: `${(value / Math.max(1, top)) * 100}%`,
                                background: "var(--stat-4)",
                              }}
                            />
                          </span>
                        </button>
                      </li>
                    );
                  })}
                  {!listed.length && (
                    <li>
                      <RankHint>'{q}'에 맞는 상권이 없습니다.</RankHint>
                    </li>
                  )}
                </RankRows>
              </>
            )}
            <RankFoot>
              <span>
                {metric === "rent" ? "월 원/㎡" : "공실률"} · 미공표{" "}
                {formatCount((markets?.features.length ?? 0) - ranked.length)}곳 제외
              </span>
              <span style={{ marginLeft: "auto" }}>누르면 그 상권으로</span>
            </RankFoot>
          </>,
          rankBody,
        )}
      {card && cardMarket && (
        <MapCard
          icon={Store}
          layer={`상가 ${measure.label} · ${quarter.label}`}
          title={cardMarket.name}
          sub={cardMarket.region}
          point={card.point}
          pinned={card.pinned}
          onClose={() => setCard(null)}
        >
          <div className={cardStyles.row}>
            <div className="dn-big">
              <b className="dn-num">{value === null ? "미공표" : displayStat(metric, value)}</b>
              <small>
                {activeType.label}
                {metric === "rent" && value !== null ? " · 월 원/㎡" : ""}
              </small>
            </div>
            {value !== null && prior !== null && (
              <span className="dn-tag is-flat dn-num">
                전 분기 {displayStat(metric, value - prior, true)}
              </span>
            )}
          </div>
          <Strip colors={colors} at={at} />
          {periodQuarters.length > 1 && (
            <div>
              <Trend
                values={periodQuarters.map(
                  ({ id }) => cardMarket[statKey(metric, kind, id)] ?? null,
                )}
              />
              <div className="dn-mini-at dn-num">
                <span>{periodQuarters[0].label}</span>
                <span>{periodQuarters.at(-1)!.label}</span>
              </div>
            </div>
          )}
          {card.pinned && (
            <>
              <hr />
              <p className="dn-sechead">
                유형별 {measure.label}
                {previous && <small>전 분기 대비</small>}
              </p>
              <dl className="dn-kv dn-num" style={{ gridTemplateColumns: "1fr auto auto" }}>
                {TYPES.map(({ value: type, label }) => {
                  const current = cardMarket[statKey(metric, type, quarter.id)] ?? null;
                  const before = previous
                    ? (cardMarket[statKey(metric, type, previous.id)] ?? null)
                    : null;
                  return (
                    <Fragment key={type}>
                      <dt>{label}</dt>
                      <dd>
                        {current === null ? (
                          <span className="na">미공표</span>
                        ) : (
                          displayStat(metric, current)
                        )}
                      </dd>
                      <dd className="na">
                        {previous
                          ? current === null || before === null
                            ? "—"
                            : displayStat(metric, current - before, true)
                          : ""}
                      </dd>
                    </Fragment>
                  );
                })}
              </dl>
            </>
          )}
        </MapCard>
      )}
    </>
  );
}
