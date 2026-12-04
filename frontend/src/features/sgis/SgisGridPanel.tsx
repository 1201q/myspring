import type { MapPalette } from "../../lib/theme";
import dockStyles from "../../ui/DockContent.module.css";
import parts from "../../ui/StatParts.module.css";
import {
  ClassLegend,
  Chips,
  Note,
  Segmented,
  Source,
  StatHead,
  When,
  YearStepper,
  ZoomHint,
} from "../../ui/StatParts";
import {
  formatSgisValue,
  sgisBins,
  sgisColors,
  SGIS_GRID_SCALES,
  SGIS_METRICS,
  useSgisGrid,
} from "./sgisGrid";
import type { SgisGridScale, SgisMetric, SgisMode } from "./sgisGrid";
import { formatCount } from "../../lib/format";

/** Metric chips in three groups (design system: StatPanel). */
const GROUPS: { title: string; metrics: SgisMetric[] }[] = [
  { title: "인구", metrics: ["population", "male", "female", "meanAge", "density"] },
  { title: "구조", metrics: ["ageing", "oldDependency", "youngDependency"] },
  { title: "가구·사업체", metrics: ["households", "businesses", "workers"] },
];
const SHORT: Partial<Record<SgisMetric, string>> = {
  male: "남자",
  female: "여자",
  households: "총가구",
  businesses: "사업체",
  workers: "종사자",
};
const short = (value: number) =>
  value >= 10000
    ? `${formatCount(value / 10000)}만`
    : value >= 1000 && value % 1000 === 0
      ? `${value / 1000}천`
      : formatCount(value);

type Props = ReturnType<typeof useSgisGrid> & {
  palette: MapPalette;
  /** Zooms the map to the level the chosen grid needs. */
  onZoom: () => void;
  /** Clicked 행정동 (dong mode), with the painted metric's value for the chosen year. */
  selection: { name: string; value: number | null } | null;
  onClear: () => void;
  currentZoom: number | null;
};

export default function SgisGridPanel({
  years,
  mode,
  meters,
  minZoom,
  zoomRequired,
  selectMeters,
  selectMode,
  boundaryDate,
  year,
  metric,
  setMetric,
  metrics,
  selectYear,
  grid,
  error,
  retry,
  palette,
  onZoom,
  selection,
  onClear,
  currentZoom,
}: Props) {
  const bins = sgisBins(mode, metric, meters);
  const colors = sgisColors(bins, palette).map(([r, g, b]) => `rgb(${r}, ${g}, ${b})`);
  const unit = mode === "dong" ? SGIS_METRICS[metric].unit : "명/칸";
  const breaks = [...bins.map((value) => short(value)), `${short(bins.at(-1) ?? 0)}+`];
  return (
    <div className={parts.stack}>
      <StatHead
        title={SGIS_METRICS[metric].label}
        when={year !== null ? <When label="통계" value={`${year}년`} /> : undefined}
      />
      <Segmented<SgisMode>
        label="지도 단위"
        options={[
          { value: "dong", label: "행정동" },
          { value: "grid", label: "격자" },
        ]}
        value={mode}
        onChange={selectMode}
      />
      {mode === "grid" && (
        <Segmented<string>
          label="격자 크기"
          options={Object.entries(SGIS_GRID_SCALES).map(([value, scale]) => ({
            value,
            label: scale.label,
          }))}
          value={String(meters)}
          onChange={(value) => selectMeters(Number(value) as SgisGridScale)}
        />
      )}
      {metrics.length > 1 && (
        <Chips<SgisMetric>
          label="표시 지표"
          groups={GROUPS.map((group) => ({
            title: group.title,
            options: group.metrics
              .filter((value) => metrics.includes(value))
              .map((value) => ({ value, label: SHORT[value] ?? SGIS_METRICS[value].label })),
          }))}
          value={metric}
          onChange={setMetric}
        />
      )}
      {years && years.length > 0 && year !== null && (
        <YearStepper years={years} value={year} onChange={selectYear} />
      )}
      {error ? (
        <p className={dockStyles["dock-error"]} role="alert">
          SGIS 자료를 불러오지 못했습니다.
          <button type="button" onClick={retry}>
            다시 시도
          </button>
        </p>
      ) : years?.length === 0 ? (
        <p className={parts["empty-hint"]} role="status">
          아직 적재된 SGIS 자료가 없습니다.
        </p>
      ) : (
        <>
          {zoomRequired && (
            <ZoomHint onZoom={onZoom}>
              {SGIS_GRID_SCALES[meters].label} 격자는 줌 {minZoom}부터 보입니다
              {currentZoom !== null && (
                <>
                  {" "}
                  · 지금 <b className="dn-num">{currentZoom.toFixed(1)}</b>
                </>
              )}
            </ZoomHint>
          )}
          {!zoomRequired && !grid && <p role="status">SGIS 자료를 불러오는 중…</p>}
          <ClassLegend
            label={SGIS_METRICS[metric].label}
            colors={colors}
            breaks={breaks}
            unit={unit}
            empty={mode === "grid" ? "자료 없음·비공개" : "자료 없음"}
          />
          {mode === "dong" &&
            (selection ? (
              <section className={parts.card} aria-label="고른 행정동">
                <div className={parts.cardHead}>
                  <span>{selection.name}</span>
                  <button type="button" onClick={onClear} aria-label="고른 행정동 해제">
                    해제
                  </button>
                </div>
                <dl className={`${parts.kv} dn-num`}>
                  <dt>
                    <span className={parts.shown}>{SGIS_METRICS[metric].label}</span>
                  </dt>
                  <dd>
                    {selection.value === null
                      ? "자료 없음"
                      : formatSgisValue(selection.value, metric)}
                  </dd>
                </dl>
              </section>
            ) : (
              <p className={parts["empty-hint"]}>
                지도에서 행정동을 누르면 고른 지표·연도의 값을 고정해 보여 줍니다.
              </p>
            ))}
        </>
      )}
      <Note>
        {mode === "dong"
          ? `${boundaryDate ? `${boundaryDate.replaceAll("-", ".")} 경계` : "SGIS 행정동 경계"}에 모든 연도를 맞춰 표시합니다. 재생 기간과 별개입니다.`
          : "격자는 거주인구만 제공합니다. 공개 격자 수치는 통계 비밀보호를 위해 조정될 수 있습니다."}
      </Note>
      <Source label="국가데이터처 SGIS" href="https://sgis.mods.go.kr/view/pss/openDataIntrcn" />
    </div>
  );
}
