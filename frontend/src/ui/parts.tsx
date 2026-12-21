// Shared parts (design system: Primitives, DataViz). Styles live in styles/parts.css.
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";

type Option<T> = { value: T; label: string; color?: string };

/**
 * A pill that opens a menu of one-of choices. The menu is a sibling glass on the body (never a
 * child of another glass), placed under the pill.
 */
export function Select<T extends string | number>({
  label,
  prefix,
  options,
  value,
  onChange,
}: {
  label: string;
  /** Muted word before the value, e.g. "노선". */
  prefix?: string;
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<{ left: number; top: number; width: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();
  const current = options.find((option) => option.value === value);
  useLayoutEffect(() => {
    if (!open || !button.current) return;
    const rect = button.current.getBoundingClientRect();
    const height = Math.min(260, options.length * 32 + 8);
    const below = rect.bottom + 4 + height <= window.innerHeight - 8;
    setPlace({
      left: Math.min(rect.left, window.innerWidth - Math.max(180, rect.width) - 8),
      top: below ? rect.bottom + 4 : Math.max(8, rect.top - 4 - height),
      width: rect.width,
    });
  }, [open, options.length]);
  useEffect(() => {
    if (!open) return;
    menu.current
      ?.querySelector<HTMLElement>('[aria-checked="true"], [role="menuitemradio"]')
      ?.focus();
    const close = (event: Event) => {
      const path = event.composedPath();
      if (menu.current && path.includes(menu.current)) return;
      if (button.current && path.includes(button.current)) return;
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("pointerdown", close, true);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", close, true);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", close);
    };
  }, [open]);
  return (
    <>
      <button
        ref={button}
        type="button"
        className="dn-select"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={`${label}: ${current?.label ?? ""}`}
        onClick={() => setOpen((value) => !value)}
      >
        {prefix && <span className="k">{prefix}</span>}
        <span>{current?.label ?? "—"}</span>
        <ChevronDown aria-hidden="true" />
      </button>
      {open &&
        place &&
        createPortal(
          <div
            ref={menu}
            id={id}
            role="menu"
            aria-label={label}
            className="dn-menu dn-raised"
            style={{
              position: "fixed",
              zIndex: "calc(var(--z-tooltip) + 8)",
              left: place.left,
              top: place.top,
              minWidth: Math.max(180, place.width),
            }}
            onKeyDown={(event) => {
              if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
              event.preventDefault();
              const items = [
                ...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? []),
              ];
              const at = items.indexOf(document.activeElement as HTMLElement);
              const next =
                (at + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
              items[next]?.focus();
            }}
          >
            {options.map((option) => (
              <button
                key={String(option.value)}
                type="button"
                role="menuitemradio"
                aria-checked={option.value === value}
                onClick={() => {
                  onChange(option.value);
                  setOpen(false);
                  button.current?.focus();
                }}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                  {option.color && <i style={{ background: option.color }} aria-hidden="true" />}
                  {option.label}
                </span>
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}

/** ‹ value › stepper for ordered choices (quarters, years). */
export function Stepper({
  label,
  value,
  onPrev,
  onNext,
}: {
  label: string;
  value: string;
  onPrev?: () => void;
  onNext?: () => void;
}) {
  return (
    <span className="dn-stepper" role="group" aria-label={label}>
      <button type="button" aria-label={`이전 ${label}`} disabled={!onPrev} onClick={onPrev}>
        <ChevronLeft aria-hidden="true" />
      </button>
      <b className="dn-num" aria-live="polite">
        {value}
      </b>
      <button type="button" aria-label={`다음 ${label}`} disabled={!onNext} onClick={onNext}>
        <ChevronRight aria-hidden="true" />
      </button>
    </span>
  );
}

/**
 * Histogram legend: one column per colour class; the bar above each swatch is how many places in
 * view fall in that class. `hover` marks the class of the place under the map card.
 */
export function HistLegend({
  label,
  colors,
  counts,
  at,
  hover,
  cap,
  foot,
}: {
  label: string;
  colors: string[];
  counts: number[];
  /** Labels under the swatches, spread from left edge to right edge. Empty strings are skipped. */
  at: string[];
  hover?: number | null;
  cap?: [ReactNode, ReactNode?];
  foot?: ReactNode;
}) {
  const max = Math.max(1, ...counts);
  return (
    <div className="dn-legend">
      {cap && (
        <div className="dn-legend-cap">
          <span>{cap[0]}</span>
          <span>{cap[1]}</span>
        </div>
      )}
      <div>
        <div
          className="dn-hist"
          role="img"
          aria-label={`${label} 범례와 분포: ${at.filter(Boolean).join(", ")}`}
        >
          {colors.map((color, index) => (
            <div key={index} className={index === hover ? "is-hover" : undefined}>
              <i
                className="b"
                style={{
                  height: `${Math.max(counts[index] ? 6 : 0, (counts[index] / max) * 100)}%`,
                }}
              />
              <i className="s" style={{ background: color }} />
            </div>
          ))}
        </div>
        <div className="dn-hist-at dn-num" aria-hidden="true">
          {at.map((text, index) =>
            text ? (
              <span key={index} style={{ left: `${(index / Math.max(1, at.length - 1)) * 100}%` }}>
                {text}
              </span>
            ) : null,
          )}
        </div>
      </div>
      {foot && <div className="dn-legend-foot">{foot}</div>}
    </div>
  );
}

/** Thin strip of classes with a caret at `at` (0–100). */
export function Strip({ colors, at }: { colors: string[]; at: number | null }) {
  const stops = colors
    .map((color, i) => `${color} ${(i / colors.length) * 100}% ${((i + 1) / colors.length) * 100}%`)
    .join(", ");
  return (
    <div
      className="dn-strip is-thin"
      style={{ background: `linear-gradient(to right, ${stops})` }}
      aria-hidden="true"
    >
      {at !== null && (
        <i className="caret" style={{ left: `${Math.max(0, Math.min(100, at))}%` }} />
      )}
    </div>
  );
}

/** Mirrored monthly bars: 개업 up, 폐업 down. The last month is solid, the others faded. */
export function MiniBars({ data, height = 40 }: { data: [number, number][]; height?: number }) {
  const mid = height / 2,
    w = 100 / Math.max(1, data.length);
  const max = Math.max(1, ...data.flat());
  return (
    <svg
      className="dn-mini"
      style={{ height }}
      viewBox={`0 0 100 ${height}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <line className="base" x1="0" x2="100" y1={mid} y2={mid} />
      {data.map(([open, close], i) => {
        const x = i * w + w * 0.15,
          bw = w * 0.7,
          ho = (open / max) * (mid - 1),
          hc = (close / max) * (mid - 1),
          past = i === data.length - 1 ? "" : " past";
        return (
          <g key={i}>
            <rect className={`o${past}`} x={x} y={mid - ho} width={bw} height={ho} rx=".6" />
            <rect className={`c${past}`} x={x} y={mid + 1} width={bw} height={hc} rx=".6" />
          </g>
        );
      })}
    </svg>
  );
}

/** Small trend line; the last point is a dot. Null values break the line. */
export function Trend({ values }: { values: (number | null)[] }) {
  const known = values.filter((v): v is number => v !== null);
  if (known.length < 2) return null;
  const min = Math.min(...known),
    max = Math.max(...known),
    n = values.length;
  const pt = (v: number, i: number) =>
    [(i / (n - 1)) * 96 + 2, 32 - ((v - min) / (max - min || 1)) * 28] as const;
  const segments: string[] = [];
  let run: string[] = [];
  values.forEach((v, i) => {
    if (v === null) {
      if (run.length > 1) segments.push(run.join(" "));
      run = [];
    } else run.push(pt(v, i).join(","));
  });
  if (run.length > 1) segments.push(run.join(" "));
  const lastIndex = values.findLastIndex((v) => v !== null);
  const last = pt(values[lastIndex]!, lastIndex);
  return (
    <svg className="dn-trend" viewBox="0 0 100 36" preserveAspectRatio="none" aria-hidden="true">
      {segments.map((points) => (
        <polyline key={points} className="ln" vectorEffect="non-scaling-stroke" points={points} />
      ))}
      <line
        className="pt"
        x1={last[0]}
        y1={last[1]}
        x2={last[0]}
        y2={last[1]}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/** 개업 : 폐업 split bar with the two counts above it. */
export function SplitBar({ open, close }: { open: number; close: number }) {
  return (
    <div>
      <div className="dn-split-nums dn-num">
        <span className="o">개업 {open.toLocaleString("ko-KR")}</span>
        <span className="c">폐업 {close.toLocaleString("ko-KR")}</span>
      </div>
      <div className="dn-split" aria-hidden="true">
        {open > 0 && <i className="o" style={{ flex: open }} />}
        {close > 0 && <i className="c" style={{ flex: close }} />}
      </div>
    </div>
  );
}
