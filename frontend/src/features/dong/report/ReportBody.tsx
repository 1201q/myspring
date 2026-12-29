import { useMemo, useRef, useState, useLayoutEffect, type ReactNode } from "react";
import type { ScopeInput } from "./benchmarks";
import type { RegionBoundaries } from "../../../data/regionBoundaries";
import type { DongReportModel } from "../dongReport";
import { buildReportModel, type ReportModel } from "./reportModel";
import ReportHeader from "./ReportHeader";
import BoundaryHero from "./BoundaryHero";
import DistributionChart from "./DistributionChart";
import { metricLabels } from "./insights";
import s from "./Report.module.css";

type Props = {
  input: ScopeInput;
  report: DongReportModel;
  regions?: RegionBoundaries | null;
  header: ReactNode;
  onLegacy: () => void;
  onRank?: () => void;
  onPickArea?: (code: string) => void;
  onPickDong?: (code: string) => void;
};
export default function ReportBody(props: Props) {
  const { input, report } = props;
  const model = useMemo(() => buildReportModel(input, report), [input, report]);
  if (model.status !== "ready")
    return (
      <>
        <button onClick={props.onLegacy}>기존 보기</button>
        <p role="status">지역 자료를 맞추고 있습니다…</p>
      </>
    );
  return <Ready key={model.key} {...props} model={model} />;
}
function Ready({
  model,
  input,
  regions,
  header,
  onLegacy,
  onRank,
  onPickArea,
  onPickDong,
}: Props & { model: Extract<ReportModel, { status: "ready" }> }) {
  const root = useRef<HTMLDivElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(0);
  const [all, setAll] = useState(false);
  const { comparison, snapshot, insight, level, code } = model;
  const { children, distributions, base } = comparison;
  const chart =
    distributions.find((d) => d.metric === insight.metric) ?? distributions.find((d) => d.rank);
  const sections = ["한눈에 보기", ...(children.length ? ["하위 지역"] : []), "자료 안내"];
  const childPick = level === "region" || children[0]?.code.length === 5 ? onPickArea : onPickDong;
  const jump = (i: number) => {
    const el = scroll.current!;
    const target = el.querySelectorAll("section")[i];
    el.scrollTop = i === 0 ? 0 : target.offsetTop;
    target.focus({ preventScroll: true });
  };
  useLayoutEffect(() => {
    const el = scroll.current!;
    const update = () => {
      const top = el.scrollTop;
      const range = el.scrollHeight - el.clientHeight;
      root.current!.style.setProperty("--fade", String(Math.max(0, 1 - top / 110)));
      root.current!.style.setProperty("--progress", String(range > 0 ? top / range : 0));
      const blocks = Array.from(el.querySelectorAll("section"));
      setCurrent(
        range > 0 && top >= range - 1
          ? blocks.length - 1
          : blocks.filter((b) => b.offsetTop <= top + 8).length - 1,
      );
    };
    const observer = new ResizeObserver(update);
    observer.observe(el);
    observer.observe(el.firstElementChild!);
    el.addEventListener("scroll", update);
    update();
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", update);
    };
  }, []);
  const value = chart ? snapshot.comparable[chart.metric] : null;
  const [label, , , unit] = metricLabels[chart?.metric ?? "turnover"];
  const height = chart?.rank
    ? Math.round(6 + (16 * (chart.rank.of - chart.rank.at)) / (chart.rank.of - 1))
    : 8;
  const amount = (v: number) => v.toLocaleString("ko-KR") + "곳";
  return (
    <div className={s.root} ref={root}>
      <div className={s.art}>
        <BoundaryHero input={input} regions={regions} height={height} />
      </div>
      <ReportHeader {...{ header, sections, current, onRank, onLegacy }} onJump={jump} />
      <div className={`${s.scroll} dn-scroll`} ref={scroll}>
        <div>
          <section tabIndex={-1}>
            <div className={s.caption}>{chart ? "높이 = " + label + " 순위" : "행정 경계"}</div>
            <h2>
              {insight.metric ? (
                <>
                  {insight.headline.split(" ").slice(0, -1).join(" ")}{" "}
                  <em>{insight.headline.split(" ").at(-1)}</em>
                </>
              ) : (
                insight.headline
              )}
            </h2>
            <p>
              {insight.metric && value !== null ? (
                <>
                  <strong>
                    {value.toFixed(1)}
                    {unit}
                  </strong>
                  {insight.description.slice(insight.description.indexOf(" ·"))}
                </>
              ) : (
                insight.description
              )}
            </p>
            <small>
              {snapshot.asOf.replaceAll("-", ".")} 기준 · {model.filter.label}
            </small>
            {chart && base && (
              <DistributionChart
                data={chart}
                code={code}
                base={base.name}
                onPick={level === "dong" ? onPickDong : level === "area" ? onPickArea : undefined}
              />
            )}
            <dl className={s.kpi}>
              <div>
                <dt>영업 점포</dt>
                <dd>{amount(snapshot.active)}</dd>
              </div>
              <div>
                <dt>1년 순증감</dt>
                <dd>
                  {snapshot.net12m > 0 ? "+" : ""}
                  {amount(snapshot.net12m)}
                </dd>
              </div>
              <div>
                <dt>3년 생존율</dt>
                <dd>
                  {snapshot.comparable.survival3 === null
                    ? "—"
                    : snapshot.comparable.survival3.toFixed(1) + "%"}
                </dd>
              </div>
            </dl>
          </section>
          {children.length > 0 && (
            <section tabIndex={-1}>
              <h3>
                <i>01</i> 하위 지역 · {children.length}곳
              </h3>
              {children.slice(0, all ? undefined : 5).map((row) => (
                <button key={row.code} className={s.row} onClick={() => childPick?.(row.code)}>
                  {row.name}
                  <span>{amount(row.summary.active)} ›</span>
                </button>
              ))}
              {children.length > 5 && (
                <button className={s.more} onClick={() => setAll(!all)}>
                  {all ? "접기" : `나머지 ${children.length - 5}곳 보기`}
                </button>
              )}
            </section>
          )}
          <section tabIndex={-1}>
            <h3>
              <i>{children.length ? "02" : "01"}</i> 자료 안내
            </h3>
            <p>
              LOCALDATA 인허가 · 행정동에 배정된 점포 기준입니다. 순증감은 기준일 직전 12개월 개업{" "}
              {snapshot.open12m.toLocaleString("ko-KR")}건에서 폐업{" "}
              {snapshot.close12m.toLocaleString("ko-KR")}건을 뺀 값입니다.
            </p>
            <p>
              3년 생존율은 관찰 대상 {amount(snapshot.denominators.survival3)} 중 3년 이상 영업한
              비율입니다. 표본이 {model.thresholds.cohort}곳 미만이면 표시하지 않습니다.
            </p>
            {snapshot.populationMonth && (
              <p>주민등록 인구 · {snapshot.populationMonth.replace("-", ".")} 기준</p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
