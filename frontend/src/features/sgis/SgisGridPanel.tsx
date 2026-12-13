import type { MapPalette } from "../../lib/theme";
import dockStyles from "../../ui/DockContent.module.css";
import parts from "../../ui/StatParts.module.css";
import { ClassLegend, DataDetails, Note, Segmented, Source, ZoomHint } from "../../ui/StatParts";
import { sgisColors, SGIS_GRID_SCALES, useSgisGrid } from "./sgisGrid";
import type { SgisGridScale } from "./sgisGrid";
import { formatCount } from "../../lib/format";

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
  currentZoom: number | null;
};

export default function SgisGridPanel({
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
  const { bins } = SGIS_GRID_SCALES[meters];
  const colors = sgisColors(bins, palette).map(
    ([r, g, b, a = 255]) => `rgba(${r}, ${g}, ${b}, ${a / 255})`,
  );
  const unit = "명/칸";
  const breaks = [...bins.map((value) => short(value)), `${short(bins.at(-1) ?? 0)}+`];
  return (
    <div className={parts.stack}>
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
          {playbackYear}년 격자 인구 자료가 없습니다.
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
            label="거주인구"
            colors={colors}
            breaks={breaks}
            unit={unit}
            empty="자료 없음·비공개"
          />
        </>
      )}
      <Note>
        {year !== null && playbackYear > year
          ? `${playbackYear}년 재생 중 · 최신 SGIS 자료(${year}년)를 표시합니다.`
          : "하단 재생 컨트롤러의 연도에 맞춰 SGIS 연간 거주인구를 표시합니다."}
      </Note>
      <DataDetails>
        <Source label="국가데이터처 SGIS" href="https://sgis.mods.go.kr/view/pss/openDataIntrcn" />
      </DataDetails>
    </div>
  );
}
