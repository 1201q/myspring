// Shared pieces for statistics and context dock tabs (design system: StatPanel, ContextLayers).
// Order inside a tab: head (name + reference time) → unit/metric controls → legend → selection →
// caveats → source.
import type { ReactNode } from "react";
import { CalendarDays, Info, Link2 } from "lucide-react";
import { formatCount } from "../lib/format";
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

export function AgeDistribution({
  ages,
  population,
}: {
  ages: (number | null)[];
  population: number | null;
}) {
  return (
    <div className={`${styles.bars} dn-num`} role="group" aria-label="10세 단위 연령 분포">
      {ages.map((count, i) => {
        const name = i === 10 ? "100세+" : `${i * 10}–${i * 10 + 9}세`;
        const share = count !== null && population ? (count / population) * 100 : 0;
        const display = count === null ? "자료 없음" : `${formatCount(count)}명`;
        return (
          <div key={i} title={`${name} ${display}`}>
            <span>{name}</span>
            <i aria-hidden="true">
              <b style={{ width: `${Math.min(100, share * 3)}%` }} />
            </i>
            <span>{count === null ? display : `${share.toFixed(0)}%`}</span>
          </div>
        );
      })}
    </div>
  );
}

type Option<T> = { value: T; label: string };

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
