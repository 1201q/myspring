import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import type { ActivitySeries } from "./playbackSeries";
import { formatMonth, monthIndex, monthNumber, monthYear } from "./playbackSeries";
import styles from "./PlaybackBar.module.css";
import { formatCount } from "../../lib/format";
import { useDismiss } from "../../lib/useDismiss";
import { stackMapPanel } from "../../ui/mapPanelStack";
import { Stepper } from "../../ui/parts";

const UNITS = [
  { value: 1, label: "1개월" },
  { value: 3, label: "3개월" },
  { value: 12, label: "12개월" },
  { value: 0, label: "누적" },
] as const;
const SPEEDS = [0.5, 1, 2, 4] as const;

type Props = {
  min: number;
  max: number;
  current: number;
  /** 보이는 기간의 첫 달(누적이면 min). */
  from: number;
  unit: number;
  onUnitChange: (unit: number) => void;
  speed: number;
  onSpeedChange: (speed: number) => void;
  playing: boolean;
  onTogglePlay: () => void;
  onStep: (direction: -1 | 1) => void;
  onSeek: (month: number) => void;
  opens: number;
  closes: number;
  series: ActivitySeries | null;
  /** 데스크톱에서 순위 시트가 열리면 재생 바의 왼쪽 한계를 340px로 옮깁니다. */
  rankOpen?: boolean;
};

const pct = (value: number, min: number, max: number) =>
  max > min ? ((value - min) / (max - min)) * 100 : 0;
const fmt = formatCount;

/** 아래 가장자리에 붙은 시간 재생 바 (design system v2: PlaybackBar). */
export default function PlaybackBar(props: Props) {
  const { min, max, current, from, unit, speed, playing, opens, closes, series, rankOpen } = props;
  const [picker, setPicker] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (picker) return stackMapPanel(root.current);
  }, [picker]);

  const unitLabel = UNITS.find((u) => u.value === unit)?.label ?? "1개월";
  const nextSpeed = SPEEDS[(SPEEDS.indexOf(speed as (typeof SPEEDS)[number]) + 1) % SPEEDS.length];
  const nextUnit = UNITS[(UNITS.findIndex((u) => u.value === unit) + 1) % UNITS.length];
  const periodLabel =
    unit === 1 || from === current
      ? formatMonth(current)
      : `${formatMonth(from)} – ${formatMonth(current)}`;

  const ticks = [2000, 2010, 2020]
    .map((y) => ({ y, at: pct(monthIndex(y, 1), min, max) }))
    .filter((t) => t.at > 6 && t.at < 94);
  const covidMonth = monthIndex(2020, 3);
  const showCovid = covidMonth >= min && covidMonth <= max;

  const scrub = (
    <div className={styles["tl-scrub"]}>
      <div className={styles["tl-track"]}>
        <Spark series={series} current={current} />
        <div
          className={styles["tl-win"]}
          style={{
            left: `${pct(from, min, max)}%`,
            width: `${Math.max(0.6, pct(current, min, max) - pct(from, min, max))}%`,
          }}
          aria-hidden="true"
        />
        {showCovid && (
          <div
            className={styles["tl-mark"]}
            style={{ left: `${pct(covidMonth, min, max)}%` }}
            aria-hidden="true"
          />
        )}
      </div>
      <input
        className={styles["pb-range"]}
        type="range"
        min={min}
        max={max}
        value={current}
        aria-label="재생 월"
        aria-valuetext={`${monthYear(current)}년 ${monthNumber(current)}월`}
        onChange={(e) => props.onSeek(Number(e.target.value))}
      />
      <div className={`${styles["tl-ticks"]} dn-num`} aria-hidden="true">
        <span style={{ left: 0 }}>{monthYear(min)}</span>
        {ticks.map((t) => (
          <span key={t.y} style={{ left: `${t.at}%` }}>
            {t.y}
          </span>
        ))}
      </div>
    </div>
  );

  return (
    <div
      className={styles["pb-wrap"]}
      data-rank-open={rankOpen ? "true" : undefined}
      ref={root}
    >
      <section className={`${styles["dn-tl"]} dn-docked`} aria-label="시간 재생">
        {/* 모바일 첫 줄 */}
        <div className={styles["tl-mhead"]}>
          <button
            type="button"
            className={styles["tl-play"]}
            aria-label={playing ? "일시정지" : "재생"}
            onClick={props.onTogglePlay}
          >
            {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
          </button>
          <button
            type="button"
            className={`${styles["tl-date"]} dn-num`}
            aria-haspopup="dialog"
            aria-expanded={picker}
            aria-label={`${monthYear(current)}년 ${monthNumber(current)}월 · 연월 고르기`}
            onClick={() => setPicker((v) => !v)}
          >
            <b>{periodLabel}</b>
          </button>
          <span
            className={`${styles.cnt} dn-num`}
            role="status"
            aria-live={playing ? "off" : "polite"}
          >
            <i className="dn-open-ink">
              <span className="dn-mark-open" aria-hidden="true" />
              <span className="visually-hidden">개업 </span>
              {fmt(opens)}
            </i>
            <i className="dn-close-ink">
              <span className="dn-mark-close" aria-hidden="true" />
              <span className="visually-hidden">폐업 </span>
              {fmt(closes)}
            </i>
          </span>
          <button
            type="button"
            className={styles["tl-unit-one"]}
            aria-label={`재생 단위 ${unitLabel}, 누르면 ${nextUnit.label}`}
            onClick={() => props.onUnitChange(nextUnit.value)}
          >
            {unitLabel}
          </button>
          <button
            type="button"
            className={`${styles["tl-spd"]} dn-num`}
            aria-label={`재생 속도 ${speed}배, 누르면 ${nextSpeed}배`}
            onClick={() => props.onSpeedChange(nextSpeed)}
          >
            {speed}×
          </button>
        </div>

        {/* 데스크톱 한 줄 */}
        <button
          type="button"
          className={styles["tl-play"]}
          aria-label={playing ? "일시정지" : "재생"}
          onClick={props.onTogglePlay}
        >
          {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
        </button>
        <div className={styles["tl-step"]}>
          <button
            type="button"
            aria-label="이전 기간"
            disabled={current <= min}
            onClick={() => props.onStep(-1)}
          >
            <ChevronLeft aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="다음 기간"
            disabled={current >= max}
            onClick={() => props.onStep(1)}
          >
            <ChevronRight aria-hidden="true" />
          </button>
        </div>
        <button
          type="button"
          className={`${styles["tl-date"]} dn-num`}
          aria-haspopup="dialog"
          aria-expanded={picker}
          aria-label={`${monthYear(current)}년 ${monthNumber(current)}월 · 연월 고르기`}
          onClick={() => setPicker((v) => !v)}
        >
          <b>{periodLabel}</b>
          <span
            className={styles.rc}
            role="status"
            aria-live={playing ? "off" : "polite"}
          >
            <i className="dn-open-ink">
              <span className="dn-mark-open" aria-hidden="true" />
              <span className="visually-hidden">개업 </span>
              {fmt(opens)}
            </i>
            <i className="dn-close-ink">
              <span className="dn-mark-close" aria-hidden="true" />
              <span className="visually-hidden">폐업 </span>
              {fmt(closes)}
            </i>
          </span>
        </button>

        {scrub}

        <div
          className={`dn-seg ${styles["pb-seg-desktop"]}`}
          role="group"
          aria-label="재생 단위"
        >
          {UNITS.map((u) => (
            <button
              type="button"
              key={u.value}
              aria-pressed={u.value === unit}
              onClick={() => props.onUnitChange(u.value)}
            >
              {u.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className={styles["tl-unit-one"]}
          aria-label={`재생 단위 ${unitLabel}, 누르면 ${nextUnit.label}`}
          onClick={() => props.onUnitChange(nextUnit.value)}
        >
          {unitLabel}
        </button>
        <button
          type="button"
          className={`${styles["tl-spd"]} dn-num`}
          aria-label={`재생 속도 ${speed}배, 누르면 ${nextSpeed}배`}
          onClick={() => props.onSpeedChange(nextSpeed)}
        >
          {speed}×
        </button>
      </section>
      {picker && (
        <MonthPicker
          min={min}
          max={max}
          current={current}
          unit={unit}
          onUnitChange={props.onUnitChange}
          onPick={(m) => {
            setPicker(false);
            props.onSeek(m);
          }}
          onClose={() => setPicker(false)}
        />
      )}
    </div>
  );
}

/** 지역 재생 파일을 내려받거나 해석하는 동안의 재생 바 로딩 상태. */
export function PlaybackBarLoading({
  text,
  percent,
  rankOpen,
}: {
  text: string;
  percent?: number;
  rankOpen?: boolean;
}) {
  return (
    <div className={styles["pb-wrap"]} data-rank-open={rankOpen ? "true" : undefined}>
      <section
        className={`${styles["dn-tl"]} ${styles["pb-loading"]} dn-docked`}
        aria-label="시간 재생"
        role="status"
      >
        <button type="button" className={styles["tl-play"]} aria-label="재생" disabled>
          <Play aria-hidden="true" />
        </button>
        <div className={styles["pb-load"]}>
          <div className={styles["pb-load-text"]}>
            <span>{text}</span>
            {percent !== undefined && <span className="dn-num">{percent}%</span>}
          </div>
          <div className={styles["dn-progress"]} aria-hidden="true">
            <i
              style={percent === undefined ? undefined : { width: `${percent}%` }}
              className={percent === undefined ? styles["is-indeterminate"] : undefined}
            />
          </div>
        </div>
      </section>
    </div>
  );
}

function Spark({ series, current }: { series: ActivitySeries | null; current: number }) {
  const paths = useMemo(() => {
    if (!series || !series.max) return null;
    const H = 13,
      mid = 16,
      gap = 0.18;
    const d = { op: "", of: "", cp: "", cf: "" };
    series.opens.forEach((o, i) => {
      const c = series.closes[i];
      const past = series.start + i * series.binSize <= current;
      const up = o ? Math.max(0.8, (o / series.max) * H) : 0;
      const dn = c ? Math.max(0.8, (c / series.max) * H) : 0;
      const x = i + gap / 2,
        w = 1 - gap;
      if (up) d[past ? "op" : "of"] += `M${x} ${mid - 1 - up}h${w}v${up}h${-w}Z`;
      if (dn) d[past ? "cp" : "cf"] += `M${x} ${mid + 1}h${w}v${dn}h${-w}Z`;
    });
    return d;
  }, [series, current]);
  return (
    <svg
      className={styles["dn-spark"]}
      viewBox={`0 0 ${series?.opens.length || 1} 32`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <line className={styles.base} x1="0" x2={series?.opens.length || 1} y1="16" y2="16" />
      {paths && (
        <>
          <path className={styles.o} d={paths.op} />
          <path className={`${styles.o} ${styles.f}`} d={paths.of} />
          <path className={styles.c} d={paths.cp} />
          <path className={`${styles.c} ${styles.f}`} d={paths.cf} />
        </>
      )}
    </svg>
  );
}

function MonthPicker({
  min,
  max,
  current,
  unit,
  onUnitChange,
  onPick,
  onClose,
}: {
  min: number;
  max: number;
  current: number;
  unit: number;
  onUnitChange: (unit: number) => void;
  onPick: (m: number) => void;
  onClose: () => void;
}) {
  const [year, setYear] = useState(monthYear(current));
  const minYear = monthYear(min);
  const maxYear = monthYear(max);
  const root = useRef<HTMLDivElement>(null);
  useDismiss(root, onClose, { ignore: `.${styles["tl-date"]}` });
  useEffect(() => {
    root.current?.querySelector<HTMLElement>(`.${styles["dn-ym-grid"]} [aria-pressed="true"]`)?.focus();
  }, []);

  return (
    <div
      className={`${styles["dn-ym"]} dn-raised`}
      role="dialog"
      aria-label="연월 고르기"
      ref={root}
    >
      <div className={styles["ym-head"]}>
        <Stepper
          label="연도"
          value={`${year}년`}
          onPrev={year > minYear ? () => setYear((y) => y - 1) : undefined}
          onNext={year < maxYear ? () => setYear((y) => y + 1) : undefined}
        />
        <small className="dn-num">
          {formatMonth(min)} – {formatMonth(max)}
        </small>
      </div>
      <div className={styles["dn-ym-grid"]}>
        {Array.from({ length: 12 }, (_, i) => {
          const m = monthIndex(year, i + 1);
          return (
            <button
              type="button"
              key={i}
              className="dn-num"
              aria-pressed={m === current}
              disabled={m < min || m > max}
              onClick={() => onPick(m)}
            >
              {i + 1}월
            </button>
          );
        })}
      </div>
      <div className="dn-seg is-full" role="group" aria-label="재생 단위">
        {UNITS.map((u) => (
          <button
            type="button"
            key={u.value}
            aria-pressed={u.value === unit}
            onClick={() => onUnitChange(u.value)}
          >
            {u.label}
          </button>
        ))}
      </div>
    </div>
  );
}
