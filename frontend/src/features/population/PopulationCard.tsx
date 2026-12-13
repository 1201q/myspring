// One 읍·면·동 of the population layer in a map card (design system: MapCard).
import { Users } from "lucide-react";
import MapCard from "../../ui/MapCard";
import type { CardPoint } from "../../ui/MapCard";
import cardStyles from "../../ui/MapCard.module.css";
import { Strip } from "../../ui/parts";
import { formatCount } from "../../lib/format";
import { dongDistrict } from "../dong/dongStatistics";
import { POPULATION_METRICS, populationValue } from "./population";
import type { PopulationMetric, PopulationRow } from "./population";

const percent = (metric: PopulationMetric) => metric === "young" || metric === "senior";
const signed = (value: number) =>
  (value > 0 ? "+" : value < 0 ? "−" : "") + formatCount(Math.abs(value));
const formatPopulation = (value: number, metric: PopulationMetric) =>
  (metric === "change" ? signed(value) : percent(metric) ? value.toFixed(1) : formatCount(value)) +
  POPULATION_METRICS[metric].unit;

export default function PopulationCard({
  name,
  fullName,
  month,
  row,
  previous,
  metric,
  scale,
  colors,
  point,
  pinned,
  onClose,
}: {
  name: string;
  fullName: string;
  /** "2026.10" */
  month: string;
  row: PopulationRow | null;
  previous: PopulationRow | null;
  metric: PopulationMetric;
  scale: number;
  colors: string[];
  point: CardPoint;
  pinned: boolean;
  onClose: () => void;
}) {
  const value = populationValue(row, previous, metric);
  const change = populationValue(row, previous, "change");
  const at =
    value === null
      ? null
      : metric === "change"
        ? 50 + Math.max(-1, Math.min(1, value / Math.max(1, scale))) * 50
        : Math.min(1, Math.abs(value) / Math.max(1, scale)) * 100;
  const ages = row?.ages ?? null;
  const peak = ages ? ages.indexOf(Math.max(...ages)) : -1;
  return (
    <MapCard
      icon={Users}
      layer={`${POPULATION_METRICS[metric].label} · ${month} 말`}
      title={name}
      sub={dongDistrict(fullName)}
      point={point}
      pinned={pinned}
      onClose={onClose}
    >
      {!row ? (
        <p className={cardStyles.note}>이 월의 자료가 없거나 현재 경계와 대응하지 않습니다.</p>
      ) : (
        <>
          <div className={cardStyles.row}>
            <div className="dn-big">
              <b className="dn-num">
                {value === null
                  ? metric === "change"
                    ? "비교 자료 없음"
                    : "자료 없음"
                  : formatPopulation(value, metric)}
              </b>
            </div>
            {metric !== "change" && change !== null && (
              <span className="dn-tag is-flat dn-num">전월 {signed(change)}</span>
            )}
          </div>
          <Strip colors={colors} at={at} />
          {pinned && (
            <>
              <hr />
              <dl className="dn-kv dn-num">
                <dt>주민등록 인구</dt>
                <dd>{formatCount(row.population)}명</dd>
                <dt>세대 수</dt>
                <dd>
                  {row.households === null ? (
                    <span className="na">자료 없음</span>
                  ) : (
                    `${formatCount(row.households)}세대`
                  )}
                </dd>
                <dt>세대당 인구</dt>
                <dd>
                  {row.households ? (
                    `${(row.population / row.households).toFixed(2)}명`
                  ) : (
                    <span className="na">자료 없음</span>
                  )}
                </dd>
              </dl>
              {ages ? (
                <div>
                  <p className="dn-sechead" style={{ marginBottom: 6 }}>
                    연령 분포
                    <small className="dn-num">
                      가장 많은 {peak === 10 ? "100세+" : `${peak * 10}대`}{" "}
                      {row.population ? Math.round((ages[peak] / row.population) * 100) : 0}%
                    </small>
                  </p>
                  <div
                    className="dn-agebars"
                    role="img"
                    aria-label={`10세 단위 연령 분포, 가장 많은 연령대 ${peak * 10}대`}
                  >
                    {ages.map((count, i) => (
                      <i
                        key={i}
                        className={i === peak ? "is-peak" : undefined}
                        style={{
                          height: `${Math.max(2, (count / Math.max(1, ages[peak])) * 100)}%`,
                        }}
                      />
                    ))}
                  </div>
                  <div className="dn-mini-at dn-num">
                    <span>0세</span>
                    <span>50</span>
                    <span>100+</span>
                  </div>
                </div>
              ) : (
                <p className={cardStyles.note}>
                  {row.ageConflict ? "연령별 인구 자료 불일치" : "연령별 인구 자료 없음"}
                </p>
              )}
              {row.aggregated && (
                <p className={cardStyles.note}>
                  현재 경계에 맞춰 여러 행정동의 자료를 합산했습니다.
                </p>
              )}
            </>
          )}
        </>
      )}
    </MapCard>
  );
}
