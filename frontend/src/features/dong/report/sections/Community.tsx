import { useState } from "react";
import { formatCount, formatDelta } from "../../../../lib/format";
import type { ReportContext } from "../useReportContext";
import type { ReadyReport } from "../reportModel";
import Apartments from "./Apartments";
import Facilities from "./Facilities";
import { Rail } from "./History";
import s from "../Community.module.css";

type Group = NonNullable<NonNullable<ReportContext["people"]>["current"]["ages"]>;
const ageLabels = ["0~9세", "10대", "20대", "30대", "40대", "50대", "60대", "70대", "80세+"];
const sizeLabels = ["1인", "2인", "3인", "4인", "5인+"];
function Profile({
  labels,
  data,
  reference,
  regional,
  unit,
}: {
  labels: string[];
  data: Group;
  reference?: { name: string; data: Group | null } | null;
  regional?: { name: string; data: Group | null } | null;
  unit: string;
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const index = picked ?? data.counts.indexOf(Math.max(...data.counts));
  const max = Math.max(1, ...data.shares, ...(reference?.data?.shares ?? []));
  return (
    <>
      <div className={s.bars}>
        {labels.map((name, i) => (
          <button
            key={name}
            aria-pressed={index === i}
            onClick={() => setPicked(i)}
            onFocus={() => setPicked(i)}
            aria-label={name + " " + data.shares[i].toFixed(1) + "%"}
          >
            <span>
              <b style={{ height: (data.shares[i] / max) * 100 + "%" }} />
              {reference?.data && (
                <i style={{ bottom: (reference.data.shares[i] / max) * 100 + "%" }} />
              )}
            </span>
            {name}
          </button>
        ))}
      </div>
      <p aria-live="polite">
        <strong>
          {labels[index]} · {formatCount(data.counts[index])}
          {unit} ({data.shares[index].toFixed(1)}%)
        </strong>
        <br />
        {[reference, regional]
          .flatMap((r) => (r?.data ? [r.name + " " + r.data.shares[index].toFixed(1) + "%"] : []))
          .join(" · ")}
      </p>
      {data.coverage < data.total && (
        <small>
          자료가 있는 {data.coverage}/{data.total}개 행정동 기준
        </small>
      )}
    </>
  );
}

function Employment({ context, model }: { context: ReportContext; model: ReadyReport }) {
  const d = context.employment;
  if (!d)
    return (
      <p>
        {context.economyLoading
          ? "직주 자료를 불러오는 중…"
          : "직주 비율을 계산할 SGIS 자료가 없습니다."}
      </p>
    );
  const max = Math.max(d.ratio, ...d.points.map((p) => p.value), 1);
  const x = (v: number) => 6 + (272 * Math.asinh(v / 100)) / Math.asinh(max / 100);
  const bins = new Map<number, number>();
  const dots = d.points.map((p) => {
    const col = Math.round(x(p.value) / 4);
    const row = bins.get(col) ?? 0;
    bins.set(col, row + 1);
    return { ...p, col, row };
  });
  const step = Math.min(4, 48 / Math.max(1, ...bins.values()));
  return (
    <>
      <h4>
        주민 100명당 종사자 <em>{d.ratio.toFixed(1)}명</em>
      </h4>
      <p>
        사업체 {formatCount(d.businesses)}곳 · 종사자 {formatCount(d.workers)}명<br />
        SGIS {d.year}년 인구 {formatCount(d.pop)}명 기준
        {d.coverage < d.total && ` · 행정동 ${d.coverage}/${d.total}곳 집계`}
      </p>
      {d.median !== null && (
        <>
          <svg
            className={s.plot}
            viewBox="0 0 284 62"
            role="img"
            aria-label="주민 100명당 종사자 분포와 중앙값"
          >
            <path stroke="currentColor" strokeDasharray="2 2" d={`M${x(d.median)} 3V60`} />
            {dots.map((p) => (
              <circle
                key={p.code}
                cx={4 * p.col}
                cy={56 - step * p.row}
                r={step * 0.42}
                fill="currentColor"
                opacity=".55"
              />
            ))}
            <path stroke="var(--accent-ink)" d={`M${x(d.ratio)} 3V56`} />
            <circle cx={x(d.ratio)} cy="56" r="4" fill="var(--accent)" />
          </svg>
          <small>
            {model.comparison.base?.name} 내 {d.points.length}곳 · 중앙값 {d.median.toFixed(1)}명 ·
            축 압축
          </small>
        </>
      )}
      <p>일하는 곳과 거주지의 규모를 비교한 값입니다. 방문자 수와는 다릅니다.</p>
    </>
  );
}

export default function Community({
  model,
  context,
}: {
  model: ReadyReport;
  context: ReportContext;
}) {
  const demo = model.report.demographics;
  const people = context.people;
  const ages = people?.current.ages,
    sizes = people?.current.sizes;
  const series = demo?.yearlySeries ?? [];
  const max = Math.max(1, ...series.map((r) => r.population));
  const min = Math.min(max, ...series.map((r) => r.population));
  return (
    <>
      {demo ? (
        <>
          <h2>
            주민 <em>{formatCount(demo.population)}명</em>이 살고 있습니다
          </h2>
          <p>
            주민등록 {demo.month}
            {demo.change !== null && " · 전월 대비 " + formatDelta(demo.change) + "명"}
          </p>
          {series.length > 1 && (
            <details className={s.fold}>
              <summary>연도별 주민 수</summary>
              <svg viewBox="0 0 284 68" className={s.plot} aria-hidden="true">
                <polyline
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="2"
                  points={series
                    .map(
                      (r, i) =>
                        `${6 + (272 * i) / (series.length - 1)},${63 - (58 * (r.population - min)) / Math.max(1, max - min)}`,
                    )
                    .join(" ")}
                />
              </svg>
              <small>각 연도 마지막 집계 월 기준</small>
              {series.map((r) => (
                <div className={s.pair} key={r.year}>
                  {r.year}년<strong>{formatCount(r.population)}명</strong>
                </div>
              ))}
            </details>
          )}
          <h4>주민의 연령 분포</h4>
          {ages ? (
            <>
              <small>
                주민등록 {demo.month}
                {people.parent?.ages && " · 가로 눈금은 " + people.parent.name + " 비중"}
              </small>
              <Profile
                labels={ageLabels}
                data={ages}
                unit="명"
                reference={people.parent && { name: people.parent.name, data: people.parent.ages }}
                regional={people.region && { name: people.region.name, data: people.region.ages }}
              />
            </>
          ) : (
            <p>연령 자료 없음</p>
          )}
          <h4>세대원 수 분포</h4>
          {demo.households !== null && (
            <p>
              {formatCount(demo.households)}세대
              {demo.peoplePerHousehold !== null &&
                " · 세대당 " + demo.peoplePerHousehold.toFixed(2) + "명"}
            </p>
          )}
          {sizes ? (
            <>
              <small>
                1인 세대 {sizes.shares[0].toFixed(1)}%
                {people.parent?.sizes && " · 가로 눈금은 " + people.parent.name + " 비중"}
              </small>
              <Profile
                labels={sizeLabels}
                data={sizes}
                unit="세대"
                reference={people.parent && { name: people.parent.name, data: people.parent.sizes }}
                regional={people.region && { name: people.region.name, data: people.region.sizes }}
              />
            </>
          ) : (
            <p>세대원 수 자료 없음</p>
          )}
        </>
      ) : (
        <p>주민등록 자료 없음</p>
      )}
      <Employment context={context} model={model} />
      {context.asset && <Rail asset={context.asset} />}
      <Apartments context={context} model={model} />
      <Facilities context={context} model={model} />
    </>
  );
}
