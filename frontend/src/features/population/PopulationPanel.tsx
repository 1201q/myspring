import { POPULATION_METRICS, populationBreaks } from "./population";
import type { PopulationMetric } from "./population";
import { formatCount } from "../../lib/format";
import { rgb } from "../../lib/theme";
import type { MapPalette } from "../../lib/theme";
import dockStyles from "../../ui/DockContent.module.css";
import parts from "../../ui/StatParts.module.css";
import { ClassLegend, Note, Source } from "../../ui/StatParts";

type Props = {
  metric: PopulationMetric;
  onMetric: (metric: PopulationMetric) => void;
  range: string;
  loaded: boolean;
  error: string;
  retry: () => void;
  matched: number;
  total: number;
  scale: number;
  palette: MapPalette;
  mode?: "legend" | "controls";
};

const CHIP: Record<PopulationMetric, string> = {
  population: "주민등록 인구",
  households: "세대 수",
  singleHousehold: "1인세대 비중",
  young: "20~39세 비중",
  senior: "60세 이상 비중",
  change: "전월 대비 증감",
};
const percent = (metric: PopulationMetric) =>
  metric === "singleHousehold" || metric === "young" || metric === "senior";
const signed = (value: number) =>
  (value > 0 ? "+" : value < 0 ? "−" : "") + formatCount(Math.abs(value));

export function PopulationDetails({ range }: { range: string }) {
  return (
    <>
      <p>
        거주자·거주불명자·재외국민을 포함하며 외국인은 제외합니다. 세대와 1인세대는 인구총조사의
        가구·1인가구와 다릅니다.
      </p>
      <p>
        제공 기간: {range || "조회 중"}. 선택 기간의 마지막 월 수치이며, 인구 증감은 전월
        대비입니다. 연령은 10세 단위이며 60세 이상 비중은 65세 이상 고령인구 비중과 다릅니다.
        1인세대 비중은 전체 주민등록 세대 대비 1인세대 비율입니다.
      </p>
      <p>
        2026.10 행정동 경계를 사용합니다. 공식 변경 이력으로 관할구역을 확인한 과거 자료는 이어
        표시합니다. 표 간 총인구·총세대나 구간 합계가 다르면 해당 분포 지표를 결측 처리합니다. 과거
        경계는 복원하지 않았습니다.
      </p>
      <p>주민등록 인구는 실제 방문객·유동인구나 업종의 수익성을 의미하지 않습니다.</p>
      <Source label="행정안전부 주민등록 인구통계" href="https://jumin.mois.go.kr/" />
      <Source
        label="행정안전부 세대원수별 세대수"
        href="https://jumin.mois.go.kr/etcStatHouseholds.do"
      />
    </>
  );
}

export default function PopulationPanel({
  metric,
  onMetric,
  range,
  loaded,
  error,
  retry,
  matched,
  total,
  scale,
  palette,
  mode = "legend",
}: Props) {
  const unit = POPULATION_METRICS[metric].unit;
  const level = (value: number) =>
    percent(metric)
      ? value.toFixed(1)
      : value >= 10000
        ? `${(value / 10000).toFixed(1).replace(/.0$/, "")}만`
        : formatCount(Math.round(value));
  const legend =
    metric === "change"
      ? {
          colors: [
            ...[...palette.statDown].reverse(),
            palette.dong[3],
            palette.stat[1],
            palette.stat[2],
            palette.stat[4],
          ],
          breaks: [signed(-Math.round(scale)), "", "", "", "", "", "", signed(Math.round(scale))],
          middle: "0",
        }
      : {
          colors: palette.stat,
          breaks: populationBreaks(scale).map(level),
          middle: undefined,
        };

  if (mode === "controls") {
    return (
      <>
        <span className="lb">인구 표시 지표</span>
        <div className="dn-pchips" role="group" aria-label="인구 표시 지표">
          {(Object.keys(POPULATION_METRICS) as PopulationMetric[]).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={metric === value}
              onClick={() => onMetric(value)}
            >
              {CHIP[value]}
            </button>
          ))}
        </div>
      </>
    );
  }

  return (
    <div className={parts.stack}>
      {error ? (
        <p className={dockStyles["dock-error"]} role="alert">
          {error}
          <button type="button" onClick={retry}>
            다시 시도
          </button>
        </p>
      ) : !loaded ? (
        <p role="status">인구 자료를 불러오는 중…</p>
      ) : (
        <>
          {matched > 0 && (
            <ClassLegend
              label={POPULATION_METRICS[metric].label}
              colors={legend.colors.map(rgb)}
              breaks={legend.breaks}
              middle={legend.middle}
              unit={unit}
            />
          )}
          {matched === 0 && (
            <p className={parts["empty-hint"]}>
              이 시점에 표시할 자료가 없습니다. 제공 기간: {range}.
            </p>
          )}
          <Note>
            {total}개 읍·면·동 중 {matched}곳 표시 · 업종 필터와 무관
          </Note>
        </>
      )}
    </div>
  );
}
