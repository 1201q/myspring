// Shared pieces for statistics and context dock tabs (design system: StatPanel, ContextLayers).
// Order inside a tab: head (name + reference time) → unit/metric controls → legend → selection →
// caveats → source.
import type { ReactNode } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Info, Link2 } from "lucide-react";
import styles from "./StatParts.module.css";

/** Tab head: what is painted, and when the data is from. */
export function StatHead({ title, when }: { title: string; when?: ReactNode }) {
  return (
    <div className={styles.head}>
      <h3>{title}</h3>
      {when}
    </div>
  );
}

/**
 * Reference-time badge. Data independent of playback: calendar + solid ("통계 2024년").
 * Data that follows the playback month: link + dashed ("재생 월 2026.10").
 */
export function When({
  label,
  value,
  linked = false,
}: {
  label: string;
  value: string;
  linked?: boolean;
}) {
  const Icon = linked ? Link2 : CalendarDays;
  return (
    <span
      className={`${styles.when}${linked ? ` ${styles.linked}` : ""}`}
      title={linked ? "재생 바의 월을 따라 바뀝니다" : "재생 기간과 별개인 자료 기준 시점"}
    >
      <Icon aria-hidden="true" />
      {label} <b className="dn-num">{value}</b>
    </span>
  );
}

type Option<T> = { value: T; label: string };

/** Full-width segmented control; the selected option is inverted. */
export function Segmented<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className={styles.field}>
      <small>{label}</small>
      <div className={styles.seg} role="group" aria-label={label}>
        {options.map((option) => (
          <button
            type="button"
            key={String(option.value)}
            aria-pressed={option.value === value}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Chip choice, optionally in titled groups. */
export function Chips<T extends string>({
  label,
  groups,
  value,
  onChange,
}: {
  label: string;
  groups: { title?: string; options: (Option<T> & { count?: number })[] }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className={styles.chipset} role="group" aria-label={label}>
      {groups.map((group, index) => (
        <div key={group.title ?? index} className={styles.chipgroup}>
          {group.title && <small>{group.title}</small>}
          <div>
            {group.options.map((option) => (
              <button
                type="button"
                key={option.value}
                className={styles.chip}
                aria-pressed={option.value === value}
                onClick={() => onChange(option.value)}
              >
                {option.label}
                {option.count !== undefined && (
                  <span className="dn-num">{option.count.toLocaleString("ko-KR")}</span>
                )}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Year stepper with one dot per available year. */
export function YearStepper({
  years,
  value,
  onChange,
}: {
  years: number[];
  value: number;
  onChange: (year: number) => void;
}) {
  const index = years.indexOf(value);
  return (
    <div className={styles.years}>
      <span className={styles.stepper} role="group" aria-label="기준연도">
        <button
          type="button"
          aria-label="이전 연도"
          disabled={index <= 0}
          onClick={() => onChange(years[index - 1])}
        >
          <ChevronLeft aria-hidden="true" />
        </button>
        <b className="dn-num" aria-live="polite">
          {value}년
        </b>
        <button
          type="button"
          aria-label="다음 연도"
          disabled={index < 0 || index >= years.length - 1}
          onClick={() => onChange(years[index + 1])}
        >
          <ChevronRight aria-hidden="true" />
        </button>
      </span>
      <span className={styles.dots} aria-hidden="true">
        {years.map((year) => (
          <i key={year} className={year === value ? styles.on : undefined} />
        ))}
      </span>
    </div>
  );
}

/**
 * Stepped legend: one swatch per class, break values under the joins (one more break than
 * colours), then the empty swatch and the unit.
 */
export function ClassLegend({
  label,
  colors,
  breaks,
  unit,
  empty = "자료 없음",
  middle,
}: {
  label: string;
  colors: string[];
  breaks: string[];
  unit: string;
  empty?: string;
  /** Diverging legends: label under the centre (e.g. "0"). */
  middle?: string;
}) {
  return (
    <div
      className={styles.classes}
      role="img"
      aria-label={`${label} 범례: ${breaks.join(", ")} ${unit}`}
    >
      <div className={styles.swatches}>
        {colors.map((color, index) => (
          <i key={index} style={{ background: color }} />
        ))}
      </div>
      <div className={`${styles.breaks} dn-num`}>
        {breaks.map((text, index) => (
          <span key={index} style={{ left: `${(index / (breaks.length - 1)) * 100}%` }}>
            {text}
          </span>
        ))}
        {middle && (
          <span className={styles.middle} style={{ left: "50%" }}>
            {middle}
          </span>
        )}
      </div>
      <div className={styles.legendFoot}>
        <span>
          <i className={styles.empty} />
          {empty}
        </span>
        <span>단위 {unit}</span>
      </div>
    </div>
  );
}

/** "Zoom in to see this" with a button that zooms to the needed level. */
export function ZoomHint({ children, onZoom }: { children: ReactNode; onZoom?: () => void }) {
  return (
    <div className={styles.zoom} role="status">
      <span>{children}</span>
      {onZoom && (
        <button type="button" onClick={onZoom}>
          확대
        </button>
      )}
    </div>
  );
}

/** Source line at the bottom of a tab. */
export function Source({ label, href }: { label: string; href: string }) {
  return (
    <p className={styles.source}>
      <Info aria-hidden="true" />
      <span>
        출처{" "}
        <a href={href} target="_blank" rel="noreferrer">
          {label}
        </a>
      </span>
    </p>
  );
}

/** Small caveat text. */
export function Note({ children }: { children: ReactNode }) {
  return <p className={styles.note}>{children}</p>;
}

type ContextSymbol = "area" | "developed" | "alley" | "stop";
const CONTEXT_LABEL: Record<ContextSymbol, string> = {
  area: "상권 경계",
  developed: "발달상권 길",
  alley: "골목상권 길",
  stop: "정류장",
};
/** Symbol key for context layers, drawn like the map (dashed outline, solid/dotted road, square stop). */
export function ContextKey({ items }: { items: ContextSymbol[] }) {
  return (
    <div className={styles.key}>
      {items.map((item) => (
        <span key={item}>
          <svg viewBox="0 0 22 10" aria-hidden="true">
            {item === "area" && (
              <rect className={styles.kArea} x="1" y="1" width="20" height="8" rx="2" />
            )}
            {item === "developed" && <path className={styles.kDev} d="M2 5h18" />}
            {item === "alley" && <path className={styles.kAlley} d="M2 5h18" />}
            {item === "stop" && (
              <rect className={styles.kStop} x="8" y="2" width="6" height="6" rx="1.5" />
            )}
          </svg>
          {CONTEXT_LABEL[item]}
        </span>
      ))}
    </div>
  );
}
