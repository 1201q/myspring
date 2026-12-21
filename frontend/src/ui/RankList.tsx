// Contents of the rank panel's tabs (design system: RankPanel). Every tab: scope line → (stats) →
// list of rows → one foot line.
import { useRef } from "react";
import type { ReactNode } from "react";
import { Search } from "lucide-react";
import styles from "./RankPanel.module.css";
import { useScrollFade } from "./useScrollFade";

/** Scope: what is ranked by what, and when. Optional control (노선 셀렉트, 검색) on the right. */
export function RankScope({ children, control }: { children: ReactNode; control?: ReactNode }) {
  return (
    <div className={`${styles.scope} dn-num`}>
      <span>{children}</span>
      {control}
    </div>
  );
}

export function RankSearch({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  return (
    <label className={`dn-search ${styles.search}`}>
      <Search aria-hidden="true" />
      <input
        type="search"
        placeholder={placeholder}
        aria-label={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

/** 개업 · 폐업 · 순증 tiles. */
export function RankStats({ opens, closes }: { opens: number; closes: number }) {
  const net = opens - closes;
  const fmt = (n: number) => n.toLocaleString("ko-KR");
  return (
    <div className={`${styles.stats} dn-num`}>
      <div>
        <small>
          <i className="dn-mark-open" aria-hidden="true" />
          개업
        </small>
        <b>{fmt(opens)}</b>
      </div>
      <div>
        <small>
          <i className="dn-mark-close" aria-hidden="true" />
          폐업
        </small>
        <b>{fmt(closes)}</b>
      </div>
      <div>
        <small>순증</small>
        <b className={net > 0 ? styles.pos : net < 0 ? styles.neg : undefined}>
          {(net > 0 ? "+" : net < 0 ? "−" : "") + fmt(Math.abs(net))}
        </b>
      </div>
    </div>
  );
}

export function RankRows({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useScrollFade(ref, [label]);
  return (
    <div ref={ref} className={`dn-scroll dn-scroll-fade ${styles.list}`}>
      <ol className="dn-items" aria-label={label}>
        {children}
      </ol>
    </div>
  );
}

export function RankFoot({ children }: { children: ReactNode }) {
  return <div className={styles.foot}>{children}</div>;
}

/** Empty / loading / error line inside a tab. */
export function RankHint({ children, role = "status" }: { children: ReactNode; role?: string }) {
  return (
    <p className={styles.hint} role={role}>
      {children}
    </p>
  );
}
