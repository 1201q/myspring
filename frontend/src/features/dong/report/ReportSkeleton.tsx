import type { ReactNode } from "react";
import s from "./ReportSkeleton.module.css";

export default function ReportSkeleton({
  header,
  status = "리포트 준비 중…",
}: {
  header: ReactNode;
  status?: string;
}) {
  return (
    <div className={s.root} aria-busy="true">
      <span className={s.srOnly} role="status">
        {status}
      </span>
      <div className={s.fixed}>
        {header}
        <div className={s.nav} aria-hidden="true">
          <span className={s.bar} style={{ width: 58, height: 14 }} />
          <span className={s.bar} style={{ width: 48, height: 24, borderRadius: 8 }} />
        </div>
      </div>
      <div className={s.body} aria-hidden="true">
        <div className={s.hero}>
          <span className={s.bar} style={{ width: "86%", height: 24 }} />
          <span className={s.bar} style={{ width: "62%", height: 24 }} />
          <span className={s.bar} style={{ width: "74%", height: 14, marginTop: 4 }} />
          <span className={s.bar} style={{ width: "44%", height: 11 }} />
        </div>
        <div className={s.dist}>
          <div className={s.row}>
            <span className={s.bar} style={{ width: 84, height: 12 }} />
            <span className={s.bar} style={{ width: 72, height: 14 }} />
          </div>
          <span className={s.bar} style={{ width: "100%", height: 54, borderRadius: 8 }} />
        </div>
        <div className={s.kpi}>
          {[0, 1, 2].map((i) => (
            <div key={i}>
              <span className={s.bar} style={{ width: 46, height: 11 }} />
              <span className={s.bar} style={{ width: 64, height: 20 }} />
            </div>
          ))}
        </div>
        <div className={s.list}>
          <span className={s.bar} style={{ width: 92, height: 14, marginBottom: 4 }} />
          <span className={s.bar} style={{ width: "100%", height: 34, borderRadius: 8 }} />
          <span className={s.bar} style={{ width: "100%", height: 34, borderRadius: 8 }} />
          <span className={s.bar} style={{ width: "100%", height: 34, borderRadius: 8 }} />
        </div>
      </div>
    </div>
  );
}
