import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { TriangleAlert } from "lucide-react";

/** Top 2px indeterminate progress bar shown while map data loads (>300ms). */
export function LoadLine({ active, label = "자료를 불러오는 중" }: { active: boolean; label?: string }) {
  if (!active) return null;
  return <div className="dn-loadline" role="progressbar" aria-label={label} />;
}

/**
 * Empty or error state block placed in situ (rank sheet, menu, card body).
 * Never apologizes; states what happened and offers one next action.
 */
export function EmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
  actionVariant = "default",
  error = false,
  menu = false,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  actionVariant?: "default" | "ghost";
  error?: boolean;
  menu?: boolean;
}) {
  const Glyph = error ? TriangleAlert : Icon;
  return (
    <div
      className={`dn-empty${error ? " is-error" : ""}${menu ? " is-menu" : ""}`}
      role={error ? "alert" : "status"}
    >
      {Glyph && (
        <span className="ic" aria-hidden="true">
          <Glyph />
        </span>
      )}
      <h4>{title}</h4>
      {description && <p>{description}</p>}
      {actionLabel && onAction && (
        <button
          type="button"
          className={`dn-btn${actionVariant === "ghost" ? " is-ghost" : ""}`}
          onClick={onAction}
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

/** Inline single-line error displayed directly under a failed layer row inside LayerPanel. */
export function LayerInlineError({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="dn-lp-err" role="alert">
      <TriangleAlert aria-hidden="true" />
      <span>{message}</span>
      {onRetry && (
        <button type="button" className="dn-btn is-xs" onClick={onRetry}>
          다시 시도
        </button>
      )}
    </div>
  );
}

/** Single-line floating status note centered below the top search bar. */
export function MapNote({
  children,
  actionLabel,
  onAction,
  secondaryLabel,
  onSecondaryAction,
}: {
  children: ReactNode;
  actionLabel?: string;
  onAction?: () => void;
  secondaryLabel?: string;
  onSecondaryAction?: () => void;
}) {
  const hasAction = Boolean((secondaryLabel && onSecondaryAction) || (actionLabel && onAction));
  return (
    <div className="dn-mapnote-wrap">
      <div className={`dn-mapnote${hasAction ? " has-action" : ""}`} role="status">
        <span>{children}</span>
        {secondaryLabel && onSecondaryAction && (
          <button type="button" className="dn-btn is-xs is-ghost" onClick={onSecondaryAction}>
            {secondaryLabel}
          </button>
        )}
        {actionLabel && onAction && (
          <button type="button" className="dn-btn is-xs" onClick={onAction}>
            {actionLabel}
          </button>
        )}
      </div>
    </div>
  );
}

/** Skeleton placeholder for the rank sheet (summary + 7 numbered rows). */
export function RankSkeleton({ rows = 7 }: { rows?: number }) {
  const widths = [68, 56, 62, 48, 58, 44, 52];
  return (
    <div className="dn-rank-skel" aria-busy="true" aria-label="순위 불러오는 중">
      <div className="dn-rank-skel-sum">
        <span className="dn-skel is-lg" style={{ width: "42%" }} />
        <span className="dn-skel is-bar" style={{ width: "100%" }} />
        <span className="dn-skel" style={{ width: "58%" }} />
      </div>
      <ol className="dn-items">
        {Array.from({ length: rows }, (_, i) => (
          <li key={i} className="dn-rrow-skel">
            <span className="no dn-num">{i + 1}</span>
            <span className="dn-skel" style={{ width: `${widths[i % widths.length]}%` }} />
            <span className="dn-skel" style={{ width: 42, justifySelf: "end" }} />
            <span className="dn-skel is-bar" style={{ gridColumn: "2 / -1", width: `${78 - i * 8}%` }} />
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Skeleton placeholder for the frameless bottom-left legend ramp. */
export function LegendSkeleton({ label = "범례 불러오는 중" }: { label?: string }) {
  return (
    <div className="dn-leg-skel" aria-busy="true" aria-label={label}>
      <span className="dn-skel is-bar" style={{ width: 216, height: 8 }} />
      <div style={{ display: "flex", justifyContent: "space-between", width: 216 }}>
        <span className="dn-skel" style={{ width: 28, height: 8 }} />
        <span className="dn-skel" style={{ width: 28, height: 8 }} />
        <span className="dn-skel" style={{ width: 28, height: 8 }} />
      </div>
    </div>
  );
}
