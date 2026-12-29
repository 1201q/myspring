import type { ReportNavigation } from "./useReportNavigation";
import { useReportContext, type Extra } from "./useReportContext";
import { useReportAsset } from "./useReportAsset";
import type { RegionalAsset } from "./reportAssets";
import type { NationalTotals } from "./benchmarks";
import History from "./sections/History";
import Community from "./sections/Community";
import Comparison from "./sections/Comparison";
import Sources, { Stores } from "./sections/Sources";
import { useMemo, useRef, useState, useLayoutEffect, type ReactNode } from "react";
import type { ScopeInput } from "./benchmarks";
import type { RegionBoundaries } from "../../../data/regionBoundaries";
import type { DongReportModel } from "../dongReport";
import { buildReportModel, type FlowInput, type ReadyReport } from "./reportModel";
import Children from "./sections/Children";
import Flow from "./sections/Flow";
import Industry from "./sections/Industry";
import Stability from "./sections/Stability";
import ReportHeader from "./ReportHeader";
import BoundaryHero from "./BoundaryHero";
import DistributionChart from "./DistributionChart";
import { metricLabels } from "./insights";
import s from "./Report.module.css";

type Props = {
  input: ScopeInput;
  report: DongReportModel;
  extra: Extra;
  flow?: FlowInput | null;
  currentMonth: number;
  onSelectCategory: (id: string) => void;
  regions?: RegionBoundaries | null;
  header: ReactNode;
  onLegacy: () => void;
  onRank?: () => void;
  position: ReportNavigation["position"];
  onPickRegion: (id: string) => void;
  onPickArea?: (code: string) => void;
  onPickDong?: (code: string) => void;
};
export default function ReportBody(props: Props) {
  const { input, report } = props;
  const national = useReportAsset<NationalTotals>(input, true, report.scopeLevel === "region");
  const model = useMemo(
    () => buildReportModel(input, report, national.data),
    [input, report, national.data],
  );
  if (model.status !== "ready")
    return (
      <div className={s.root}>
        <div className={s.fixed}>{props.header}</div>
        <div className={`${s.scroll} dn-scroll`}>
          <p role="status">지역 자료를 맞추고 있습니다…</p>
          <button className={s.more} onClick={props.onLegacy}>
            기존 보기
          </button>
        </div>
      </div>
    );
  return (
    <Ready
      key={model.key}
      {...props}
      model={model}
      retryNational={national.failed ? national.retry : undefined}
    />
  );
}
function Ready({
  model,
  retryNational,
  extra,
  flow,
  currentMonth,
  onSelectCategory,
  input,
  regions,
  header,
  onLegacy,
  onRank,
  position,
  onPickRegion,
  onPickArea,
  onPickDong,
}: Props & { model: ReadyReport; retryNational?: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(0);

  const { comparison, snapshot, insight, level, code } = model;
  const { children, distributions, base } = comparison;
  const chart =
    distributions.find((d) => d.metric === insight.metric) ?? distributions.find((d) => d.rank);
  const pickPeer = level === "dong" ? onPickDong : level === "area" ? onPickArea : onPickRegion;
  const childPick = level === "region" || children[0]?.code.length === 5 ? onPickArea : onPickDong;
  const [near, setNear] = useState(false);
  const historyTarget = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setNear(true);
          observer.disconnect();
        }
      },
      { root: scroll.current, rootMargin: "450px 0px" },
    );
    observer.observe(historyTarget.current!);
    return () => observer.disconnect();
  }, []);
  const asset = useReportAsset<RegionalAsset>(input, false, near || current > 0);
  const context = useReportContext(input, model, extra, asset.data);
  const chapters = [
    ...(children.length
      ? [{ title: "하위 지역", body: <Children model={model} onPick={childPick} /> }]
      : []),
    {
      title: "상권 변화",
      body: (
        <div ref={historyTarget}>
          <Flow model={model} currentMonth={currentMonth} flow={flow} />
          {asset.data && <History asset={asset.data} filter={model.filter.id} stock />}
          {asset.failed && (
            <button className={s.more} onClick={asset.retry}>
              추가 집계 자료 다시 시도
            </button>
          )}
        </div>
      ),
    },
    {
      title: "업종 구성",
      body: (
        <>
          <Industry model={model} onSelect={onSelectCategory} />
          <Stores extra={extra} />
        </>
      ),
    },
    {
      title: "영업 안정성",
      body: (
        <>
          <Stability model={model} />
          {asset.data && <History asset={asset.data} filter={model.filter.id} />}
        </>
      ),
    },
    { title: "인구·생활", body: <Community model={model} context={context} /> },
    ...(comparison.base && comparison.peerCount > 1
      ? [
          {
            title: "지역 비교",
            body: <Comparison context={context} model={model} onPick={pickPeer} />,
          },
        ]
      : []),
  ];
  const sections = ["한눈에 보기", ...chapters.map((c) => c.title), "자료 안내"];
  const jump = (i: number) => {
    const el = scroll.current!;
    const target = el.querySelectorAll<HTMLElement>("[data-chapter]")[i];
    el.scrollTop = i === 0 ? 0 : target.offsetTop;
    target.focus({ preventScroll: true });
  };
  useLayoutEffect(() => {
    const el = scroll.current!;
    const saved = position.read();
    let restoring = saved?.key === model.key;
    const stop = () => {
      restoring = false;
    };
    const events = ["wheel", "pointerdown", "keydown", "touchstart"];
    const panel = root.current!;
    events.forEach((name) => panel.addEventListener(name, stop, true));
    const update = (event?: Event) => {
      if (!el.clientHeight) return;
      const blocks = Array.from(el.querySelectorAll<HTMLElement>("[data-chapter]"));
      if (!event && saved && restoring) {
        const target = blocks.find((b) => b.dataset.chapter === saved.chapter);
        if (target) el.scrollTop = target.offsetTop + saved.offset;
      }
      const top = el.scrollTop;
      const range = el.scrollHeight - el.clientHeight;
      const fade = String(Math.max(0, 1 - top / 110));
      root.current!.style.setProperty("--fade", fade);
      root.current!.style.setProperty("--progress", String(range > 0 ? top / range : 0));
      panel.closest<HTMLElement>("[data-sheet-hero]")?.style.setProperty("--hero-fade", fade);
      el.classList.toggle("is-scrolled", top > 1);
      el.classList.toggle("is-scroll-end", top + el.clientHeight >= el.scrollHeight - 1);
      const block = blocks.filter((b) => b.offsetTop <= top + 8).at(-1) ?? blocks[0];
      position.save({
        key: model.key,
        chapter: block.dataset.chapter!,
        offset: top - block.offsetTop,
      });
      setCurrent(
        range > 0 && top >= range - 1
          ? blocks.length - 1
          : blocks.filter((b) => b.offsetTop <= top + 8).length - 1,
      );
    };
    const observer = new ResizeObserver(() => update());
    observer.observe(el);
    observer.observe(el.firstElementChild!);
    el.addEventListener("scroll", update);
    update();
    return () => {
      events.forEach((name) => panel.removeEventListener(name, stop, true));
      observer.disconnect();
      el.removeEventListener("scroll", update);
      panel.closest<HTMLElement>("[data-sheet-hero]")?.style.removeProperty("--hero-fade");
    };
  }, [model.key, position]);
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
      <div className={`${s.scroll} dn-scroll dn-scroll-fade`} data-preserve-scroll ref={scroll}>
        <div>
          <section data-chapter="summary" tabIndex={-1}>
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
            {retryNational && (
              <button className={s.more} onClick={retryNational}>
                전국 비교 자료 다시 시도
              </button>
            )}
            {model.filter.id && (
              <button className={s.more} onClick={() => onSelectCategory("")}>
                전체 업종으로 돌아가기
              </button>
            )}
            {chart && base && (
              <DistributionChart data={chart} code={code} base={base.name} onPick={pickPeer} />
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
          {chapters.map(({ title, body }, index) => (
            <section key={title} data-chapter={title} tabIndex={-1}>
              <h3>
                <i>{String(index + 1).padStart(2, "0")}</i>
                {title}
              </h3>
              {body}
            </section>
          ))}
          <section data-chapter="sources" tabIndex={-1}>
            <h3>
              <i>{String(chapters.length + 1).padStart(2, "0")}</i> 자료 안내
            </h3>
            <Sources model={model} />
          </section>
        </div>
      </div>
    </div>
  );
}
