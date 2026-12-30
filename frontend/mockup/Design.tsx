import { useEffect, useRef, useState } from "react";
import { SlidersHorizontal, X } from "lucide-react";

const colors = [
  ["패널", "--surface-raised"],
  ["검색·재생 바", "--surface"],
  ["강조", "--accent"],
  ["강조 텍스트", "--accent-ink"],
  ["개업", "--open"],
  ["폐업", "--close"],
] as const;
const radii = [
  ["목록·버튼", "--radius-md"],
  ["패널", "--radius-lg"],
  ["재생 바", "--radius-xl"],
  ["바텀시트", "--radius-sheet"],
] as const;

export default function Design({ theme, onChange }: { theme: string; onChange: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [changes, setChanges] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState(false);
  const selector = `html[data-theme="${theme}"]`;
  const css = Object.entries(changes)
    .map(([key, value]) => `  ${key}: ${value};`)
    .join("\n");
  const rules = css ? `${selector} {\n${css}\n}` : "";
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  const update = (key: string, value: string) => {
    setCopied(false);
    setChanges((prev) => ({ ...prev, [key]: value }));
    onChange();
  };
  const token = (key: string) =>
    changes[key] ?? getComputedStyle(document.documentElement).getPropertyValue(key).trim();
  return (
    <div className="design-tools" ref={ref}>
      <style>{rules}</style>
      <button
        className="dn-surface design-trigger"
        aria-label="디자인 실험"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <SlidersHorizontal size={15} /> 디자인
      </button>
      {open && (
        <section className="dn-raised design-panel" aria-label="디자인 실험">
          <header>
            <strong>{theme === "dark" ? "다크" : "라이트"} 테마</strong>
            <button className="dn-iconbtn" aria-label="디자인 닫기" onClick={() => setOpen(false)}>
              <X />
            </button>
          </header>
          <div className="design-fields dn-scroll">
            {colors.map(([name, key]) => (
              <label key={key}>
                {name}
                <input
                  type="color"
                  value={token(key)}
                  onChange={(e) => update(key, e.target.value)}
                />
              </label>
            ))}
            {radii.map(([name, key]) => (
              <label key={key}>
                {name}
                <input
                  type="range"
                  min="0"
                  max="32"
                  value={parseInt(token(key))}
                  onChange={(e) => update(key, e.target.value + "px")}
                />
                <output>{token(key)}</output>
              </label>
            ))}
            {rules && (
              <textarea
                aria-label="변경한 CSS"
                readOnly
                value={rules}
                onFocus={(e) => e.target.select()}
              />
            )}
          </div>
          <footer>
            <button
              className="dn-chip"
              disabled={!rules}
              onClick={() => {
                setChanges({});
                setCopied(false);
                onChange();
              }}
            >
              초기화
            </button>
            <button
              className="dn-chip is-on"
              disabled={!rules}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(rules);
                  setCopied(true);
                } catch {
                  ref.current?.querySelector("textarea")?.select();
                }
              }}
            >
              {copied ? "복사됨" : "CSS 복사"}
            </button>
          </footer>
        </section>
      )}
    </div>
  );
}
