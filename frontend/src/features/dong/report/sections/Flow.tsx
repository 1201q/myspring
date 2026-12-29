import { useState } from "react";
import { formatCount, formatDelta } from "../../../../lib/format";
import { formatMonth } from "../../../playback/playbackSeries";
import { MiniBars } from "../../../../ui/parts";
import { reportPlayback, type ReadyReport, type FlowInput } from "../reportModel";
import AnnualFlowChart from "../charts/AnnualFlowChart";
import s from "../Report.module.css";

export default function Flow({
  model,
  flow,
  currentMonth,
}: {
  model: ReadyReport;
  flow?: FlowInput | null;
  currentMonth: number;
}) {
  const request = flow?.requestHistory;
  const full = flow?.full;
  const data = flow ? reportPlayback(model, currentMonth, flow.includeTemporary, flow) : null;
  const monthly = data?.monthly;
  const [picked, setPicked] = useState<number | null>(null);
  const delta = monthly ? monthly.open - monthly.close : 0;
  const index = monthly && picked !== null ? picked - monthly.from : -1;
  const point = monthly?.months[index];
  const missing = flow?.error
    ? "자료를 불러오지 못했습니다."
    : flow && (!data || flow.pending)
      ? "자료를 불러오는 중…"
      : "표시할 자료가 없습니다.";
  return (
    <>
      {monthly ? (
        <>
          <h2>
            {monthly.months.length}개월 동안{" "}
            {delta === 0 ? (
              monthly.open ? (
                "개업과 폐업 건수가 같았습니다"
              ) : (
                "개업과 폐업이 없었습니다"
              )
            ) : (
              <>
                {delta > 0 ? "개업이 폐업보다" : "폐업이 개업보다"}{" "}
                <em>{formatCount(Math.abs(delta))}건</em> 많았습니다
              </>
            )}
          </h2>
          <p>
            {formatMonth(monthly.from)} – {formatMonth(currentMonth)} · 재생 월 기준
            <br />
            <span className={s.plus}>개업 {formatCount(monthly.open)}건</span> ·{" "}
            <span className={s.minus}>폐업 {formatCount(monthly.close)}건</span> · 순증감{" "}
            {formatDelta(delta)}건
          </p>
          <h4>월별 개업과 폐업</h4>
          <div className={s.months}>
            <MiniBars data={monthly.months} height={92} />
            <div>
              {monthly.months.map(([o, c], i) => {
                const month = monthly.from + i;
                return (
                  <button
                    key={month}
                    aria-label={`${formatMonth(month)} 개업 ${o}건 폐업 ${c}건`}
                    aria-pressed={index === i}
                    onClick={() => setPicked(month)}
                    onFocus={() => setPicked(month)}
                    onPointerEnter={(e) => {
                      if (e.pointerType === "mouse") setPicked(month);
                    }}
                  />
                );
              })}
            </div>
          </div>
          <div className={s.legend}>
            <span>{formatMonth(monthly.from)}</span>
            <span>{formatMonth(currentMonth)}</span>
          </div>
          <small>
            {point && picked !== null
              ? `${formatMonth(picked)} · 개업 ${formatCount(point[0])}건 · 폐업 ${formatCount(point[1])}건`
              : "막대를 선택하면 월별 수치를 볼 수 있습니다."}
          </small>
        </>
      ) : (
        <p>월별 개폐업 · {missing}</p>
      )}
      {!full && request && !flow?.pending && !flow?.error ? (
        <button className={s.more} onClick={request}>
          연도별 개폐업 불러오기
        </button>
      ) : full && data?.annualFlow && data.annualFlow.years.length >= 2 ? (
        <div className={s.annual}>
          <AnnualFlowChart series={data.annualFlow} />
        </div>
      ) : (
        <p>연도별 개폐업 · {missing}</p>
      )}
      <p>
        지도 재생 자료 · {flow?.includeTemporary ? "한시 점포 포함" : "한시 점포 제외"}. 집계 기간과
        지역 배정 방식이 상단 인허가 통계와 다를 수 있습니다.
      </p>
    </>
  );
}
