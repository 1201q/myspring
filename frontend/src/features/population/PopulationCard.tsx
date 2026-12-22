// One 읍·면·동 of the population layer in a map card (design system: MapCard).
import { FileBarChart2, Users } from "lucide-react";
import MapCard from "../../ui/MapCard";
import type { CardPoint } from "../../ui/MapCard";
import cardStyles from "../../ui/MapCard.module.css";
import { Strip } from "../../ui/parts";
import { formatCount } from "../../lib/format";
import { dongDistrict } from "../dong/dongStatistics";
import { POPULATION_METRICS, populationValue } from "./population";
import type { PopulationMetric, PopulationRow } from "./population";

const percent = (metric: PopulationMetric) =>
  metric === "singleHousehold" || metric === "young" || metric === "senior";
const HOUSEHOLD_SIZE_LABELS = ["1인", "2인", "3인", "4인", "5인+"] as const;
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
  onOpenReport,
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
  onOpenReport?: () => void;
  onClose: () => void;
}) {
  const value = populationValue(row, previous, metric);
  const change = populationValue(row, previous, "change");
  const singleShare = populationValue(row, previous, "singleHousehold");
  const at =
    value === null
      ? null
      : metric === "change"
        ? 50 + Math.max(-1, Math.min(1, value / Math.max(1, scale))) * 50
        : Math.min(1, Math.abs(value) / Math.max(1, scale)) * 100;
  const ages = row?.ages ?? null;
  const peak = ages ? ages.indexOf(Math.max(...ages)) : -1;
  const sizes = row?.householdSizes ?? null;
  const sizePeak = sizes ? sizes.indexOf(Math.max(...sizes)) : -1;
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
            {metric === "population" && change !== null && (
              <span className="dn-tag is-flat dn-num">전월 {signed(change)}명</span>
            )}
            {metric === "singleHousehold" && sizes && (
              <span className="dn-tag is-flat dn-num">{formatCount(sizes[0])}세대</span>
            )}
          </div>
          <Strip colors={colors} at={at} />
          <hr />
          <dl className="dn-kv dn-num">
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
                  {row.households === null ? (
                    <span className="na">자료 없음</span>
                  ) : (
                    `${formatCount(row.households)}세대`
                  )}
                </dd>
              </>
            )}
            {metric !== "singleHousehold" && (
              <>
                <dt>1인세대 비중</dt>
                <dd>
                  {singleShare === null ? (
                    <span className="na">자료 없음</span>
                  ) : (
                    `${singleShare.toFixed(1)}%`
                  )}
                </dd>
              </>
            )}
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
          {sizes ? (
            <div>
              <p className="dn-sechead" style={{ marginBottom: 6 }}>
                세대원수 분포
                <small className="dn-num">
                  가장 많은 {HOUSEHOLD_SIZE_LABELS[sizePeak]}{" "}
                  {row.households ? Math.round((sizes[sizePeak] / row.households) * 100) : 0}%
                </small>
              </p>
              <div
                className="dn-agebars"
                role="img"
                aria-label={`세대원수별 분포, 가장 많은 구성 ${HOUSEHOLD_SIZE_LABELS[sizePeak]}`}
              >
                {sizes.map((count, i) => (
                  <i
                    key={HOUSEHOLD_SIZE_LABELS[i]}
                    className={i === sizePeak ? "is-peak" : undefined}
                    style={{
                      height: `${Math.max(2, (count / Math.max(1, sizes[sizePeak])) * 100)}%`,
                    }}
                    title={`${HOUSEHOLD_SIZE_LABELS[i]} ${formatCount(count)}세대${row.households ? ` (${((count / row.households) * 100).toFixed(1)}%)` : ""}`}
                  />
                ))}
              </div>
              <div
                className="dn-mini-at dn-num"
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(5, 1fr)",
                  textAlign: "center",
                }}
              >
                {HOUSEHOLD_SIZE_LABELS.map((label) => (
                  <span key={label}>{label}</span>
                ))}
              </div>
            </div>
          ) : (
            <p className={cardStyles.note}>
              {row.householdSizeConflict ? "세대원수별 자료 불일치" : "세대원수별 자료 없음"}
            </p>
          )}
          {row.aggregated && (
            <p className={cardStyles.note}>현재 경계에 맞춰 여러 행정동의 자료를 합산했습니다.</p>
          )}
          {pinned && onOpenReport && (
            <button
              type="button"
              className="dn-btn"
              style={{ width: "100%" }}
              onClick={onOpenReport}
            >
              <FileBarChart2 size={14} aria-hidden="true" />
              동네 상권 리포트 보기
            </button>
          )}
        </>
      )}
    </MapCard>
  );
}
