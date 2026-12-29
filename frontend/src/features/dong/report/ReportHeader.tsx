import { useRef, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import s from "./Report.module.css";

export default function ReportHeader({
  header,
  sections,
  current,
  onJump,
  onRank,
  onLegacy,
}: {
  header: ReactNode;
  sections: string[];
  current: number;
  onJump: (i: number) => void;
  onRank?: () => void;
  onLegacy: () => void;
}) {
  const menu = useRef<HTMLDetailsElement>(null);
  return (
    <div className={s.fixed}>
      {header}
      <div className={s.nav}>
        <span>{sections[current]}</span>
        <details
          ref={menu}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false;
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape" && e.currentTarget.open) {
              e.stopPropagation();
              e.currentTarget.open = false;
              e.currentTarget.querySelector("summary")?.focus();
            }
          }}
        >
          <summary>
            목차 <ChevronDown size={14} />
          </summary>
          <div>
            {sections.map((title, i) => (
              <button
                key={title}
                onClick={() => {
                  menu.current!.open = false;
                  onJump(i);
                }}
              >
                {title}
              </button>
            ))}
            {onRank && (
              <button
                onClick={() => {
                  menu.current!.open = false;
                  onRank();
                }}
              >
                순위 보기
              </button>
            )}
            <button onClick={onLegacy}>기존 보기</button>
          </div>
        </details>
      </div>
      <div className={s.progress} />
    </div>
  );
}
