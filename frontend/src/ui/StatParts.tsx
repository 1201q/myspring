// Shared pieces for the frameless Legend and LayerChips sub-controls (design system v2).
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Info } from "lucide-react";
import { useLegendMenu } from "./legendMenu";
import styles from "./StatParts.module.css";
import { slidingIndicator } from "../lib/slidingIndicator";

/** Legend meta line: title ▾ (opens layer chip menu) · reference time · info popover. */
export function StatHead({
  title,
  when,
  details,
}: {
  title: string;
  when?: ReactNode;
  details?: ReactNode;
}) {
  const openMenu = useLegendMenu();
  return (
    <div className={styles.meta}>
      {openMenu ? (
        <button
          type="button"
          className={styles.titleBtn}
          aria-label={`${title} 설정 열기`}
          onClick={openMenu}
        >
          <span>{title}</span>
          <ChevronDown aria-hidden="true" />
        </button>
      ) : (
        <span className={styles.titleText}>{title}</span>
      )}
      {when && (
        <>
          <span className={styles.sep} aria-hidden="true">
            ·
          </span>
          {when}
        </>
      )}
      {details && (
        <>
          <span className={styles.sep} aria-hidden="true">
            ·
          </span>
          <DataDetails inline>{details}</DataDetails>
        </>
      )}
    </div>
  );
}

/**
 * Reference-time label for frameless Legend:
 * linked -> "↻ <value>", fixed -> "<value>" (or "<label> <value>").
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
  return (
    <span
      className={styles.when}
      title={linked ? "재생 바의 월을 따라 바뀝니다" : "재생 기간과 별개인 자료 기준 시점"}
    >
      {linked ? `↻ ${value}` : `${label ? `${label} ` : ""}${value}`}
    </span>
  );
}

type Option<T> = { value: T; label: string };

/** Full-width segmented control; the selected cell is raised inside the well. */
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
      <div ref={slidingIndicator} className="dn-seg is-full" role="group" aria-label={label}>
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
 * Stepped legend: one swatch per class, break values under the joins,
 * then the empty swatch and unit (or hovered value).
 */
export function ClassLegend({
  activeIndex,
  label,
  colors,
  breaks,
  unit,
  empty = "자료 없음",
  middle,
  rightLabel,
}: {
  label: string;
  colors: string[];
  activeIndex?: number;
  breaks: string[];
  unit: string;
  empty?: string;
  /** Diverging legends: label under the centre (e.g. "0"). */
  middle?: string;
  /** Optional hovered place readout on the right side of the foot line. */
  rightLabel?: string;
}) {
  const hasActive = activeIndex !== undefined && activeIndex >= 0;
  return (
    <div
      className={styles.classes}
      role="img"
      aria-label={`${label} 범례: ${breaks.filter(Boolean).join(", ")} ${unit}`}
    >
      <div className={styles.swatches}>
        {colors.map((color, index) => (
          <i
            key={index}
            data-active={index === activeIndex}
            data-dim={hasActive && index !== activeIndex}
            style={{ background: color }}
          />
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
        <span className="dn-num">{rightLabel ?? (unit ? `단위 ${unit}` : "")}</span>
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

/** Info popover button (ⓘ) for caveats & source inside the frameless Legend. */
export function DataDetails({ children, inline }: { children: ReactNode; inline?: boolean }) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; preferTop: boolean } | null>(null);

  useLayoutEffect(() => {
    if (!open || !btnRef.current) return;
    const rect = btnRef.current.getBoundingClientRect();
    const w = Math.min(272, window.innerWidth - 24);
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - w - 12));
    const preferTop = rect.top > window.innerHeight * 0.45;
    setPos({
      left,
      top: preferTop ? Math.max(12, rect.top - 8) : Math.min(window.innerHeight - 200, rect.bottom + 8),
      preferTop,
    });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      const path = event.composedPath();
      if (popRef.current && path.includes(popRef.current)) return;
      if (btnRef.current && path.includes(btnRef.current)) return;
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        btnRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <span className={styles.infoWrap}>
      <button
        ref={btnRef}
        type="button"
        className={styles.infoBtn}
        aria-label="자료 기준 및 출처"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <Info aria-hidden="true" />
        {!inline && <span>자료 기준·출처</span>}
      </button>
      {open &&
        pos &&
        createPortal(
          <div
            ref={popRef}
            className={`${styles.infoPop} dn-raised dn-scroll`}
            role="dialog"
            aria-label="자료 기준 및 출처"
            style={{
              left: pos.left,
              top: pos.top,
              transform: pos.preferTop ? "translateY(-100%)" : undefined,
            }}
          >
            {children}
          </div>,
          document.body,
        )}
    </span>
  );
}

/** Source line inside info popover. */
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
