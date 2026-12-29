import { useRef, useEffect } from "react";
import type { Popup } from "maplibre-gl";
import { formatCount } from "../../../../lib/format";
import type { ReportContext } from "../useReportContext";
import type { ReadyReport } from "../reportModel";
import type { NamedPoint } from "../../useDongInfraSummary";
import s from "../Community.module.css";

const labels = { schools: "학교", culture: "문화시설", markets: "전통시장", hospitals: "종합병원" };
export default function Facilities({
  context,
  model,
}: {
  context: ReportContext;
  model: ReadyReport;
}) {
  const { map, infra, infraLoading, requestInfra, economy } = context;
  const popup = useRef<Popup | null>(null);
  const request = useRef(0);
  useEffect(
    () => () => {
      request.current++;
      popup.current?.remove();
    },
    [map],
  );
  async function focus(p: NamedPoint) {
    if (!map) return;
    const id = ++request.current;
    const { Popup } = await import("maplibre-gl");
    if (id !== request.current) return;
    popup.current?.remove();
    map.flyTo({ center: [p.lng, p.lat], zoom: Math.max(map.getZoom(), 16), duration: 600 });
    popup.current = new Popup({ closeOnClick: true, focusAfterOpen: false })
      .setLngLat([p.lng, p.lat])
      .setText(p.name)
      .addTo(map);
  }
  const list = (rows: NamedPoint[]) =>
    rows.slice(0, model.level === "dong" ? undefined : 3).map((p, i) => (
      <button className={s.link} key={i} disabled={!map} onClick={() => focus(p)}>
        {p.name} {p.sub && <small>{p.sub}</small>} {map && "↗"}
      </button>
    ));
  const outside = infra?.stations.filter((st) => !st.inDong) ?? [];
  return (
    <>
      <h4>경계 안의 주요 시설</h4>
      {requestInfra && context.asset ? (
        <>
          {context.asset.places.map((p, i) => (
            <details className={s.fold} key={i}>
              <summary>
                {Object.values(labels)[i]} {formatCount(p.count)}곳
              </summary>
              <small>{p.date} · 좌표가 확인된 시설 중 최대 3곳</small>
              {list(
                p.items.map((item) => ({
                  name: item.name,
                  lng: item.coordinates[0],
                  lat: item.coordinates[1],
                })),
              )}
            </details>
          ))}
          <button className={s.link} onClick={requestInfra}>
            도시철도 역·노선 전체 확인
          </button>
        </>
      ) : requestInfra ? (
        <button className={s.link} onClick={requestInfra}>
          이 지역 시설 집계하기
        </button>
      ) : infra ? (
        <>
          <small>
            {model.level === "dong"
              ? "시설명을 누르면 지도에 표시합니다."
              : "유형별 최대 3곳을 예시로 표시합니다."}
          </small>
          {(["schools", "culture", "markets", "hospitals"] as const).map((k) => {
            const rows = infra.points[k];
            return (
              <details key={k} className={s.fold}>
                <summary>
                  {labels[k]} {rows ? formatCount(rows.length) + "곳" : "조회 실패"}
                </summary>
                <small>{infra.dates[k]} · 좌표 제공 시설 기준</small>
                {rows && list(rows)}
              </details>
            );
          })}
          <details className={s.fold}>
            <summary>
              도시철도 역·노선{" "}
              {infra.stationPoints ? formatCount(infra.stationPoints.length) + "개" : "조회 실패"}
            </summary>
            <small>환승역은 노선별로 집계합니다.</small>
            {infra.stationPoints && list(infra.stationPoints)}
            {model.level === "dong" && outside.length > 0 && (
              <p>
                경계 밖 주변 역 후보 · {outside.map((p) => p.name).join(" · ")}
                <br />
                행정동을 감싼 사각형의 주변부까지 조회한 결과로 도보 거리와 다릅니다.
              </p>
            )}
          </details>
        </>
      ) : (
        <p>{infraLoading ? "시설 자료를 불러오는 중…" : "시설 자료 없음"}</p>
      )}
      {model.level !== "region" && (
        <details className={s.fold}>
          <summary>주변 상권 임대료·공실률</summary>
          <p>
            한국부동산원 · 경계가 겹치는 상권 최대 3곳의 분기별 자료입니다. 지역 전체 평균과
            다릅니다.
          </p>
          {economy?.rents.length ? (
            economy.rents.map((r, i) => (
              <div key={i}>
                <h4>
                  {r.name} · {r.quarter}
                </h4>
                <small>월 임대료(원/㎡) · 공실률</small>
                {(["small", "large", "complex"] as const).map((k, j) => {
                  const rent = r[`${k}Rent`],
                    vac = r[`${k}Vacancy`];
                  return (
                    <div className={s.pair} key={k}>
                      {["소규모", "중대형", "집합"][j]}
                      <strong>
                        {rent === null ? "—" : formatCount(rent)} ·{" "}
                        {vac === null ? "—" : vac.toFixed(1) + "%"}
                      </strong>
                    </div>
                  );
                })}
              </div>
            ))
          ) : (
            <p>
              {context.economyLoading
                ? "조회 중…"
                : economy?.rentFailed
                  ? "임대료 조회 실패"
                  : "해당 상권 자료 없음"}
            </p>
          )}
        </details>
      )}
    </>
  );
}
