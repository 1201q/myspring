import type { ReadyReport } from "../reportModel";
import type { Extra } from "../useReportContext";
import { formatCount } from "../../../../lib/format";
import s from "../Community.module.css";

export function Stores({ extra }: { extra: Extra }) {
  const { semas, semasLoading, semasError, onRetrySemas } = extra;
  return (
    <details className={s.fold}>
      <summary>전체 상가 · 소상공인시장진흥공단</summary>
      <p>
        인허가 대상 외 업종도 포함된 별도 조사입니다. 지도 업종 필터와 무관하며 인허가 수치에 더하지
        않습니다.
      </p>
      {semasError ? (
        <button className={s.link} onClick={onRetrySemas}>
          조회 실패 · 다시 시도
        </button>
      ) : semas ? (
        <>
          <h4>
            {formatCount(semas.total)}곳 · {semas.asOfMonth}
          </h4>
          {semas.densityPer1000 !== null && <p>주민 천 명당 {semas.densityPer1000.toFixed(1)}곳</p>}
          {[semas.majors, semas.nonPermit].map((rows, i) => (
            <div key={i}>
              <h4>{i ? "비인허가 업종 요약" : "10대 분류"}</h4>
              {rows.map((r) => (
                <div key={r.id} className={s.pair}>
                  {r.name}
                  <strong>
                    {formatCount(r.count)}곳 · {r.share.toFixed(1)}%
                  </strong>
                </div>
              ))}
            </div>
          ))}
        </>
      ) : (
        <p>{semasLoading ? "조회 중…" : "상가 자료 없음"}</p>
      )}
    </details>
  );
}
export default function Sources({ model }: { model: ReadyReport }) {
  const { snapshot } = model;
  return (
    <>
      <p>
        LOCALDATA 인허가 · {snapshot.asOf} · {model.filter.label}. 행정동에 배정된 점포 기준이며
        한시 점포는 제외합니다. 직전 12개월 개업 {formatCount(snapshot.open12m)}건에서 폐업{" "}
        {formatCount(snapshot.close12m)}건을 빼 순증감을 계산합니다.
      </p>
      <p>
        3년 생존율은 관찰 대상 {formatCount(snapshot.denominators.survival3)}곳 중 3년 이상 영업한
        비율입니다. 표본이 {model.thresholds.cohort}곳 미만이면 표시하지 않습니다.
      </p>
      {snapshot.populationMonth && (
        <p>
          행정안전부 주민등록 · {snapshot.populationMonth}. 연령·세대 비중은 각 항목의 자료가 있는
          지역을 합산합니다.
        </p>
      )}
      <p>
        직주 비율은 통계청 SGIS의 종사자 수와 인구를 함께 확인할 수 있는 행정동만 집계합니다.
        주민등록 인구로 대체하지 않습니다.
      </p>
      <p>
        SGIS · vuski/admdongkor 행정 경계(CC BY 4.0). 단순화된 경계 선분을 기준으로 인접 지역을
        판정하므로 실제 경계와 차이가 있을 수 있습니다.
      </p>
    </>
  );
}
