import type { MapPalette } from "../../lib/theme";
import dockStyles from "../../ui/DockContent.module.css";
import parts from "../../ui/StatParts.module.css";
import { ClassLegend, DataDetails, Note, Segmented, Source, ZoomHint } from "../../ui/StatParts";
import { Select } from "../../ui/parts";
import { SGIS_GRID_SCALES, SGIS_METRICS, sgisBins, sgisColors, useSgisGrid } from "./sgisGrid";
import type { SgisGridScale, SgisMetric } from "./sgisGrid";
import { formatCount } from "../../lib/format";

const short = (value: number) =>
  value >= 10000
    ? `${formatCount(value / 10000)}만`
    : value >= 1000 && value % 1000 === 0
      ? `${value / 1000}천`
      : formatCount(value);

const METRIC_OPTIONS = (Object.keys(SGIS_METRICS) as SgisMetric[]).map((value) => ({
  value,
  label: SGIS_METRICS[value].optionLabel,
}));

type Props = ReturnType<typeof useSgisGrid> & {
  palette: MapPalette;
  /** Zooms the map to the level the chosen grid needs. */
  onZoom: () => void;
  currentZoom: number | null;
};

export default function SgisGridPanel({
  metric,
  selectMetric,
  years,
  meters,
  hasDistrict,
  minZoom,
  zoomRequired,
  selectMeters,
  year,
  playbackYear,
  grid,
  error,
  retry,
  palette,
  onZoom,
  currentZoom,
}: Props) {
  const meta = SGIS_METRICS[metric];
  const bins = sgisBins(metric, meters);
  const colors = sgisColors(metric, meters, palette).map(
    ([r, g, b, a = 255]) => `rgba(${r}, ${g}, ${b}, ${a / 255})`,
  );
  const breaks =
    metric === "jobRatio"
      ? ["주거", "", "", "", "", "", "", "업무"]
      : [...bins.map((value) => short(value)), `${short(bins.at(-1) ?? 0)}+`];
  return (
    <div className={parts.stack}>
      <div className={parts.ctl}>
        <Select<SgisMetric>
          label="표시 지표"
          prefix="지표"
          options={METRIC_OPTIONS}
          value={metric}
          onChange={selectMetric}
        />
      </div>
      <Segmented<string>
        label="격자 크기"
        options={Object.entries(SGIS_GRID_SCALES)
          .filter(([value]) => value !== "100" || hasDistrict)
          .map(([value, scale]) => ({
            value,
            label: scale.label,
          }))}
        value={String(meters)}
        onChange={(value) => selectMeters(Number(value) as SgisGridScale)}
      />
      {!hasDistrict && <Note>시군구를 선택하면 100m 격자로 볼 수 있습니다.</Note>}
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
      ) : years && year === null ? (
        <p className={parts["empty-hint"]} role="status">
          {playbackYear}년 격자 {meta.label} 자료가 없습니다.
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
            label={meta.label}
            colors={colors}
            breaks={breaks}
            middle={metric === "jobRatio" ? "1.0" : undefined}
            unit={meta.unit}
            empty="자료 없음·비공개"
          />
        </>
      )}
      <Note>
        {year !== null && playbackYear > year
          ? `${playbackYear}년 재생 중 · 최신 SGIS 자료(${year}년)를 표시합니다.`
          : `하단 재생 컨트롤러의 연도에 맞춰 SGIS 연간 ${meta.label}를 표시합니다.`}
      </Note>
      <DataDetails>
        {metric !== "population" && (
          <>
            <p>
              2023년 사업체·종사자는 2024년과 동일한 제11차 한국표준산업분류(9023) 기준을
              적용했습니다.
            </p>
            <p>
              소수 격자(사업체·종사자 2 이하 등)는 통계 비밀보호에 따라 0으로 마스킹되거나
              비공개됩니다.
            </p>
          </>
        )}
        {metric === "jobRatio" && (
          <p>
            직주비는 격자별 종사자 수를 거주인구로 나눈 비율입니다. 1.0보다 크면 주간 업무·상업
            비중이, 작으면 야간 거주 비중이 높음을 뜻합니다. 실제 유동인구와 다릅니다.
          </p>
        )}
        <Source label="국가데이터처 SGIS" href="https://sgis.mods.go.kr/view/pss/openDataIntrcn" />
      </DataDetails>
    </div>
  );
}
