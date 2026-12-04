import { POPULATION_METRICS, populationBreaks, populationValue } from "./population";
import type { PopulationMetric, PopulationRow } from "./population";
import { formatCount } from "../../lib/format";
import { rgb } from "../../lib/theme";
import type { MapPalette } from "../../lib/theme";
import dockStyles from "../../ui/DockContent.module.css";
import parts from "../../ui/StatParts.module.css";
import { AgeDistribution, Chips, ClassLegend, Note, Source, StatHead, When } from "../../ui/StatParts";

type Props = {
  metric: PopulationMetric;
  onMetric: (metric: PopulationMetric) => void;
  /** "2026-10": the playback month this layer follows. */
  month: string;
  range: string;
  loaded: boolean;
  error: string;
  retry: () => void;
  matched: number;
  total: number;
  scale: number;
  selection: { name: string; row: PopulationRow | null; previous: PopulationRow | null } | null;
  onClear: () => void;
  palette: MapPalette;
};

const CHIP: Record<PopulationMetric, string> = {
  population: "주민등록 인구",
  households: "세대 수",
  young: "20~39세 비중",
  senior: "60세 이상 비중",
  change: "전월 대비 증감",
};
const percent = (metric: PopulationMetric) => metric === "young" || metric === "senior";
/** Signed count with a real minus sign ("−42", "+959"). */
const signed = (value: number) =>
  (value > 0 ? "+" : value < 0 ? "−" : "") + formatCount(Math.abs(value));
const formatValue = (value: number, metric: PopulationMetric) =>
  (metric === "change" ? signed(value) : percent(metric) ? value.toFixed(1) : formatCount(value)) +
  POPULATION_METRICS[metric].unit;

/** 인구·세대 tab (design system: StatPanel). Follows the playback month, so its badge is linked. */
export default function PopulationPanel({
  metric,
  onMetric,
  month,
  range,
  loaded,
  error,
  retry,
  matched,
  total,
  scale,
  selection,
  onClear,
  palette,
}: Props) {
  const row = selection?.row ?? null;
  const change = populationValue(row, selection?.previous ?? null, "change");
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
  return (
    <div className={parts.stack}>
      <StatHead
        title={POPULATION_METRICS[metric].label}
        when={<When label="재생 월" value={month.replace("-", ".")} linked />}
      />
      <Chips<PopulationMetric>
        label="표시 지표"
        groups={[
          {
            options: (Object.keys(POPULATION_METRICS) as PopulationMetric[]).map((value) => ({
              value,
              label: CHIP[value],
            })),
          },
        ]}
        value={metric}
        onChange={onMetric}
      />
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
              이 시점에 표시할 자료가 없습니다. 제공 기간: {range}. 재생 기간의 마지막 월을 기준으로
              조회합니다.
            </p>
          )}
          {selection ? (
            <section className={parts.card} aria-label="고른 읍·면·동 인구">
              <div className={parts.cardHead}>
                <span>{selection.name}</span>
                <button type="button" onClick={onClear} aria-label="인구 상세 선택 해제">
                  해제
                </button>
              </div>
              {row ? (
                <>
                  <dl className={`${parts.kv} dn-num`}>
                    {(() => {
                      const value = populationValue(row, selection.previous, metric);
                      return (
                        <>
                          <dt>
                            <span className={parts.shown}>{POPULATION_METRICS[metric].label}</span>
                          </dt>
                          <dd>
                            {value !== null
                              ? formatValue(value, metric)
                              : metric === "change"
                                ? "비교 자료 없음"
                                : percent(metric) && row.ageConflict
                                  ? "자료 불일치"
                                  : "자료 없음"}
                          </dd>
                        </>
                      );
                    })()}
                    {metric !== "population" && (
                      <>
                        <dt>주민등록 인구</dt>
                        <dd>{formatCount(row.population)}명</dd>
                      </>
                    )}
                    {metric !== "households" && (
                      <>
                        <dt>세대 수</dt>
                        <dd>
                          {row.households === null
                            ? "자료 없음"
                            : `${formatCount(row.households)}세대`}
                        </dd>
                      </>
                    )}
                    <dt>세대당 인구</dt>
                    <dd>
                      {row.households
                        ? `${(row.population / row.households).toFixed(2)}명`
                        : "자료 없음"}
                    </dd>
                    {metric !== "change" && (
                      <>
                        <dt>전월 대비</dt>
                        <dd>{change === null ? "비교 자료 없음" : `${signed(change)}명`}</dd>
                      </>
                    )}
                  </dl>
                  {row.aggregated && (
                    <p className={parts.note}>
                      현재 지도 경계에 맞춰 여러 행정동의 자료를 합산했습니다.
                    </p>
                  )}
                  {row.ages ? (
                    <AgeDistribution ages={row.ages} population={row.population} />
                  ) : (
                    <p className={parts.note}>
                      {row.ageConflict ? "연령별 인구 자료 불일치" : "연령별 인구 자료 없음"}
                    </p>
                  )}
                </>
              ) : (
                <p className={parts.note}>이 월의 자료가 없거나 현재 경계와 대응하지 않습니다.</p>
              )}
            </section>
          ) : (
            <p className={parts["empty-hint"]}>
              지도에서 읍·면·동을 누르면 인구·세대와 연령 분포를 볼 수 있습니다.
            </p>
          )}
          <Note>
            회색은 자료 없음 · 표시 가능 {matched}/{total}개 읍·면·동 · 업종 필터와 무관
          </Note>
        </>
      )}
      <details className={parts.details}>
        <summary>자료 기준과 해석</summary>
        <p>
          거주자·거주불명자·재외국민을 포함하며 외국인은 제외합니다. 세대는 인구총조사의 가구와
          다릅니다.
        </p>
        <p>
          제공 기간: {range || "조회 중"}. 선택 기간의 마지막 월 수치이며, 인구 증감은 전월
          대비입니다. 연령은 10세 단위이며 60세 이상 비중은 65세 이상 고령인구 비중과 다릅니다.
        </p>
        <p>
          2026.10 행정동 경계를 사용합니다. 공식 변경 이력으로 관할구역을 확인한 과거 자료는 이어
          표시합니다. 두 표의 총인구나 연령 합계가 다르면 연령 지표를 결측 처리합니다. 과거 경계는
          복원하지 않았습니다.
        </p>
        <p>주민등록 인구는 실제 방문객·유동인구나 업종의 수익성을 의미하지 않습니다.</p>
      </details>
      <Source label="행정안전부 주민등록 인구통계" href="https://jumin.mois.go.kr/" />
    </div>
  );
}
