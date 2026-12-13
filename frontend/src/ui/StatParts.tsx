// Shared pieces for statistics and context dock tabs (design system: StatPanel, ContextLayers).
// Order inside a tab: head (name + reference time) → unit/metric controls → legend → selection →
// caveats → source.
import type { ReactNode } from "react";
import { CalendarDays, ChevronDown, Info, Link2 } from "lucide-react";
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

/**
 * Stepped legend: one swatch per class, break values under the joins (one more break than
 * colours), then the empty swatch and the unit.
 */
export function ClassLegend({
  activeIndex,
  label,
  colors,
  breaks,
  unit,
  empty = "자료 없음",
  middle,
}: {
  label: string;
  colors: string[];
  activeIndex?: number;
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
      aria-label={`${label} 범례: ${breaks.filter(Boolean).join(", ")} ${unit}`}
    >
      <div className={styles.swatches}>
        {colors.map((color, index) => (
          <i key={index} data-active={index === activeIndex} style={{ background: color }} />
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

export function DataDetails({ children }: { children: ReactNode }) {
  return (
    <details className={styles.details}>
      <summary>
        <Info aria-hidden="true" />
        자료 기준 및 출처
        <ChevronDown aria-hidden="true" />
      </summary>
      <div>{children}</div>
    </details>
  );
}

export function MarkerRow({
  color,
  diamond,
  children,
  count,
}: {
  color: string;
  diamond?: boolean;
  children: ReactNode;
  count: ReactNode;
}) {
  return (
    <div className={styles.markerRow}>
      <i aria-hidden="true" data-diamond={diamond} style={{ backgroundColor: color }} />
      {children}
      <b className="dn-num">{count}</b>
    </div>
  );
}

/** Source line at the bottom of a tab. */
export function Source({ label, href }: { label: string; href: string }) {
  return (
    <p className={styles.source}>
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
