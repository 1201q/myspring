import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { Check, Info, X } from "lucide-react";
import type { LayerState } from "./layers";
import {
  DEFAULT_LAYER_STYLES,
  MARK_COLORS,
  POI_NAME_LABEL,
  POI_SHAPES,
  SIZE_OPTIONS,
  STYLE_TARGET_META,
  findPoiConflict,
  formatOpacityPct,
  isDefaultLayerStyle,
} from "./layerStyles";
import type {
  BizPalette,
  DongPalette,
  LayerStyles,
  PoiShape,
  PoiSize,
  PoiStyleKey,
  StatPalette,
  StyleTargetKey,
} from "./layerStyles";
import type { MarkColorKey } from "../lib/theme";
import PoiShapeIcon from "./PoiShapeIcon";
import styles from "./LayerStyle.module.css";

const TARGET_META = STYLE_TARGET_META;

const DONG_PALETTES: { key: DongPalette; label: string; vars: string[] }[] = [
  {
    key: "default",
    label: "기본 (청록–주황)",
    vars: [
      "var(--dong-neg-3)",
      "var(--dong-neg-2)",
      "var(--dong-neg-1)",
      "var(--dong-even)",
      "var(--dong-pos-1)",
      "var(--dong-pos-2)",
      "var(--dong-pos-3)",
    ],
  },
  {
    key: "safe",
    label: "색약 안전 (파랑–주황)",
    vars: [
      "var(--dong-safe-neg-3)",
      "var(--dong-safe-neg-2)",
      "var(--dong-safe-neg-1)",
      "var(--dong-safe-even)",
      "var(--dong-safe-pos-1)",
      "var(--dong-safe-pos-2)",
      "var(--dong-safe-pos-3)",
    ],
  },
  {
    key: "mintRose",
    label: "민트–장미",
    vars: [
      "var(--dong-mintrose-neg-3)",
      "var(--dong-mintrose-neg-2)",
      "var(--dong-mintrose-neg-1)",
      "var(--dong-mintrose-even)",
      "var(--dong-mintrose-pos-1)",
      "var(--dong-mintrose-pos-2)",
      "var(--dong-mintrose-pos-3)",
    ],
  },
  {
    key: "indigoAmber",
    label: "남색–호박",
    vars: [
      "var(--dong-indigoamber-neg-3)",
      "var(--dong-indigoamber-neg-2)",
      "var(--dong-indigoamber-neg-1)",
      "var(--dong-indigoamber-even)",
      "var(--dong-indigoamber-pos-1)",
      "var(--dong-indigoamber-pos-2)",
      "var(--dong-indigoamber-pos-3)",
    ],
  },
];

const STAT_PALETTES: { key: StatPalette; label: string; vars: string[] }[] = [
  {
    key: "blue",
    label: "파랑",
    vars: ["var(--stat-1)", "var(--stat-2)", "var(--stat-3)", "var(--stat-4)", "var(--stat-5)"],
  },
  {
    key: "violet",
    label: "보라",
    vars: [
      "var(--stat-violet-1)",
      "var(--stat-violet-2)",
      "var(--stat-violet-3)",
      "var(--stat-violet-4)",
      "var(--stat-violet-5)",
    ],
  },
  {
    key: "emerald",
    label: "초록",
    vars: [
      "var(--stat-emerald-1)",
      "var(--stat-emerald-2)",
      "var(--stat-emerald-3)",
      "var(--stat-emerald-4)",
      "var(--stat-emerald-5)",
    ],
  },
  {
    key: "amber",
    label: "주황",
    vars: [
      "var(--stat-amber-1)",
      "var(--stat-amber-2)",
      "var(--stat-amber-3)",
      "var(--stat-amber-4)",
      "var(--stat-amber-5)",
    ],
  },
  {
    key: "rose",
    label: "장미",
    vars: [
      "var(--stat-rose-1)",
      "var(--stat-rose-2)",
      "var(--stat-rose-3)",
      "var(--stat-rose-4)",
      "var(--stat-rose-5)",
    ],
  },
  {
    key: "gray",
    label: "회색",
    vars: [
      "var(--stat-gray-1)",
      "var(--stat-gray-2)",
      "var(--stat-gray-3)",
      "var(--stat-gray-4)",
      "var(--stat-gray-5)",
    ],
  },
];

const BIZ_PALETTES: { key: BizPalette; label: string; openVar: string; closeVar: string }[] = [
  { key: "default", label: "기본 (청록 · 주황)", openVar: "var(--open)", closeVar: "var(--close)" },
  {
    key: "safe",
    label: "색약 안전 (파랑 · 주황)",
    openVar: "var(--dong-safe-pos-3)",
    closeVar: "var(--dong-safe-neg-3)",
  },
];

function withGwaWa(word: string): string {
  const code = word.charCodeAt(word.length - 1);
  if (code >= 0xac00 && code <= 0xd7a3) {
    return (code - 0xac00) % 28 === 0 ? `${word}와` : `${word}과`;
  }
  return `${word}와`;
}
function isPoiTarget(key: StyleTargetKey): key is PoiStyleKey {
  return key === "schools" || key === "hospitals" || key === "markets" || key === "culture";
}

function OpacityControl({
  value,
  defaultValue,
  onChange,
}: {
  value: number;
  defaultValue: number;
  onChange: (next: number) => void;
}) {
  const pct = Math.round(value * 100);
  const defaultPct = Math.round(defaultValue * 100);
  const fillPct = ((pct - 20) / 80) * 100;
  const defaultPosPct = ((defaultPct - 20) / 80) * 100;
  return (
    <div className={styles.sec}>
      <div className={styles.lb}>
        <span>투명도</span>
        <span className={`${styles.lbVal} dn-num`}>{pct}%</span>
      </div>
      <input
        type="range"
        min={20}
        max={100}
        step={5}
        value={pct}
        aria-label="투명도"
        aria-valuetext={`${pct}%`}
        className={styles.range}
        style={{ "--v": `${fillPct}%` } as CSSProperties}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
      />
      <div className={`${styles.rangeEnds} dn-num`}>
        <span>20%</span>
        <button
          type="button"
          className={styles.rangeDefault}
          style={{ left: `${defaultPosPct}%` }}
          onClick={() => onChange(defaultValue)}
        >
          기본 {formatOpacityPct(defaultValue)}
        </button>
        <span>100%</span>
      </div>
    </div>
  );
}

export function LayerStyleContent({
  target,
  layerStyles,
  layers,
  onChange,
  dongSequential = false,
  mobile = false,
}: {
  target: StyleTargetKey;
  layerStyles: LayerStyles;
  layers: LayerState;
  onChange: (next: LayerStyles) => void;
  dongSequential?: boolean;
  mobile?: boolean;
}) {
  const wrapClass = mobile ? styles.mobileBody : styles.body;

  if (target === "dong") {
    const cur = layerStyles.dong;
    if (dongSequential) {
      const currentLabel =
        STAT_PALETTES.find((p) => p.key === cur.statPalette)?.label ?? "파랑";
      return (
        <div className={wrapClass}>
          <div className={styles.sec}>
            <div className={styles.lb}>
              <span>색 팔레트</span>
              <span className={styles.lbVal}>{currentLabel}</span>
            </div>
            <div className={styles.palOpts} role="radiogroup" aria-label="동별 분석 색 팔레트">
              {STAT_PALETTES.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  role="radio"
                  aria-checked={cur.statPalette === opt.key}
                  className={styles.palOpt}
                  onClick={() =>
                    onChange({ ...layerStyles, dong: { ...cur, statPalette: opt.key } })
                  }
                >
                  <span className={styles.strip} aria-hidden="true">
                    {opt.vars.map((v, i) => (
                      <i key={i} style={{ background: v }} />
                    ))}
                  </span>
                  <span className={styles.palName}>{opt.label}</span>
                  <Check className={styles.palCheck} aria-hidden="true" />
                </button>
              ))}
            </div>
          </div>
          <OpacityControl
            value={cur.opacity}
            defaultValue={DEFAULT_LAYER_STYLES.dong.opacity}
            onChange={(opacity) => onChange({ ...layerStyles, dong: { ...cur, opacity } })}
          />
          <div className={styles.sec}>
            <p className={styles.note}>범례와 지도 카드 견본도 같은 팔레트로 바뀝니다.</p>
          </div>
        </div>
      );
    }
    const currentDongLabel =
      DONG_PALETTES.find((p) => p.key === cur.palette)?.label.split(" ")[0] ?? "기본";
    return (
      <div className={wrapClass}>
        <div className={styles.sec}>
          <div className={styles.lb}>
            <span>색 팔레트</span>
            <span className={styles.lbVal}>{currentDongLabel}</span>
          </div>
          <div className={styles.palOpts} role="radiogroup" aria-label="동별 분석 색 팔레트">
            {DONG_PALETTES.map((opt) => (
              <button
                key={opt.key}
                type="button"
                role="radio"
                aria-checked={cur.palette === opt.key}
                className={styles.palOpt}
                onClick={() =>
                  onChange({ ...layerStyles, dong: { ...cur, palette: opt.key } })
                }
              >
                <span className={styles.strip} aria-hidden="true">
                  {opt.vars.map((v, i) => (
                    <i key={i} style={{ background: v }} />
                  ))}
                </span>
                <span className={styles.palName}>{opt.label}</span>
                <Check className={styles.palCheck} aria-hidden="true" />
              </button>
            ))}
          </div>
        </div>
        <OpacityControl
          value={cur.opacity}
          defaultValue={DEFAULT_LAYER_STYLES.dong.opacity}
          onChange={(opacity) => onChange({ ...layerStyles, dong: { ...cur, opacity } })}
        />
        <div className={styles.sec}>
          <p className={styles.note}>범례와 지도 카드 견본도 같은 팔레트로 바뀝니다.</p>
        </div>
      </div>
    );
  }

  if (target === "population" || target === "landPrice") {
    const cur = layerStyles[target];
    const defOpacity = DEFAULT_LAYER_STYLES[target].opacity;
    const currentLabel = STAT_PALETTES.find((p) => p.key === cur.palette)?.label ?? "파랑";
    return (
      <div className={wrapClass}>
        <div className={styles.sec}>
          <div className={styles.lb}>
            <span>색 팔레트</span>
            <span className={styles.lbVal}>{currentLabel}</span>
          </div>
          <div
            className={styles.palOpts}
            role="radiogroup"
            aria-label={`${TARGET_META[target].title} 색 팔레트`}
          >
            {STAT_PALETTES.map((opt) => (
              <button
                key={opt.key}
                type="button"
                role="radio"
                aria-checked={cur.palette === opt.key}
                className={styles.palOpt}
                onClick={() =>
                  onChange({ ...layerStyles, [target]: { ...cur, palette: opt.key } })
                }
              >
                <span className={styles.strip} aria-hidden="true">
                  {opt.vars.map((v, i) => (
                    <i key={i} style={{ background: v }} />
                  ))}
                </span>
                <span className={styles.palName}>{opt.label}</span>
                <Check className={styles.palCheck} aria-hidden="true" />
              </button>
            ))}
          </div>
        </div>
        <OpacityControl
          value={cur.opacity}
          defaultValue={defOpacity}
          onChange={(opacity) => onChange({ ...layerStyles, [target]: { ...cur, opacity } })}
        />
        <div className={styles.sec}>
          <p className={styles.note}>범례와 지도 카드 견본도 같은 팔레트로 바뀝니다.</p>
        </div>
      </div>
    );
  }

  if (target === "landZones" || target === "elevation") {
    const cur = layerStyles[target];
    const defOpacity = DEFAULT_LAYER_STYLES[target].opacity;
    const noteText =
      target === "landZones"
        ? "용도지역 색은 지도 관례를 따르므로 투명도만 바꿉니다."
        : "고도 색은 지도 관례를 따르므로 투명도만 바꿉니다.";
    return (
      <div className={wrapClass}>
        <OpacityControl
          value={cur.opacity}
          defaultValue={defOpacity}
          onChange={(opacity) => onChange({ ...layerStyles, [target]: { opacity } })}
        />
        <div className={styles.sec}>
          <p className={styles.note}>{noteText}</p>
        </div>
      </div>
    );
  }

  if (target === "biz") {
    const cur = layerStyles.biz;
    const sizeLabel = SIZE_OPTIONS.find((s) => s.key === cur.size)?.label ?? "보통";
    return (
      <div className={wrapClass}>
        <div className={styles.sec}>
          <div className={styles.lb}>
            <span>색 쌍</span>
            <span className={styles.lbVal}>{cur.palette === "safe" ? "색약 안전" : "기본"}</span>
          </div>
          <div className={styles.palOpts} role="radiogroup" aria-label="개업·폐업 점 색 쌍">
            {BIZ_PALETTES.map((opt) => (
              <button
                key={opt.key}
                type="button"
                role="radio"
                aria-checked={cur.palette === opt.key}
                className={styles.palOpt}
                onClick={() =>
                  onChange({ ...layerStyles, biz: { ...cur, palette: opt.key } })
                }
              >
                <span className={styles.pair} aria-hidden="true">
                  <i className={styles.pairDot} style={{ background: opt.openVar }} />
                  <i className={styles.pairRing} style={{ borderColor: opt.closeVar }} />
                </span>
                <span className={styles.palName}>{opt.label}</span>
                <Check className={styles.palCheck} aria-hidden="true" />
              </button>
            ))}
          </div>
        </div>
        <div className={styles.sec}>
          <div className={styles.lb}>
            <span>크기</span>
            <span className={styles.lbVal}>{sizeLabel}</span>
          </div>
          <div className="dn-seg is-full" role="radiogroup" aria-label="개업·폐업 점 크기">
            {SIZE_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                role="radio"
                aria-checked={cur.size === opt.key}
                aria-pressed={cur.size === opt.key}
                onClick={() => onChange({ ...layerStyles, biz: { ...cur, size: opt.key } })}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
        <div className={styles.sec}>
          <p className={styles.note}>
            채운 점(개업)과 빈 고리(폐업) 모양은 고정이며, 색 쌍은 재생 바·순위에도 함께 적용됩니다.
          </p>
        </div>
      </div>
    );
  }

  if (isPoiTarget(target)) {
    const cur = layerStyles[target];
    const shapeLabel = POI_SHAPES.find((s) => s.key === cur.shape)?.label ?? "원";
    const colorEntry = MARK_COLORS.find((c) => c.key === cur.color) ?? MARK_COLORS[0];
    const sizeLabel = SIZE_OPTIONS.find((s) => s.key === cur.size)?.label ?? "보통";
    const conflict = findPoiConflict(layerStyles, layers, target);

    const updatePoi = (
      patch: Partial<{ shape: PoiShape; color: MarkColorKey; size: PoiSize; showLabel: boolean }>,
    ) => {
      onChange({ ...layerStyles, [target]: { ...cur, ...patch } });
    };

    return (
      <div className={wrapClass}>
        <div className={styles.sec}>
          <div className={styles.lb}>
            <span>모양</span>
            <span className={styles.lbVal}>{shapeLabel}</span>
          </div>
          <div
            className={styles.shapes}
            role="radiogroup"
            aria-label={`${POI_NAME_LABEL[target]} 모양`}
          >
            {POI_SHAPES.map((opt) => (
              <button
                key={opt.key}
                type="button"
                role="radio"
                aria-checked={cur.shape === opt.key}
                aria-label={opt.label}
                title={opt.label}
                onClick={() => updatePoi({ shape: opt.key })}
              >
                <PoiShapeIcon shape={opt.key} color={colorEntry.cssVar} size={14} />
              </button>
            ))}
          </div>
        </div>

        <div className={styles.sec}>
          <div className={styles.lb}>
            <span>색</span>
            <span className={styles.lbVal}>{colorEntry.label}</span>
          </div>
          <div
            className={styles.swatches}
            role="radiogroup"
            aria-label={`${POI_NAME_LABEL[target]} 색`}
          >
            {MARK_COLORS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                role="radio"
                aria-checked={cur.color === opt.key}
                aria-label={opt.label}
                title={opt.label}
                style={{ background: opt.cssVar }}
                onClick={() => updatePoi({ color: opt.key })}
              />
            ))}
          </div>
        </div>

        <div className={styles.sec}>
          <div className={styles.lb}>
            <span>크기</span>
            <span className={styles.lbVal}>{sizeLabel}</span>
          </div>
          <div
            className="dn-seg is-full"
            role="radiogroup"
            aria-label={`${POI_NAME_LABEL[target]} 크기`}
          >
            {SIZE_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                role="radio"
                aria-checked={cur.size === opt.key}
                aria-pressed={cur.size === opt.key}
                onClick={() => updatePoi({ size: opt.key })}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className={styles.toggleRow}
            role="switch"
            aria-checked={cur.showLabel}
            onClick={() => updatePoi({ showLabel: !cur.showLabel })}
          >
            <span>이름 표시</span>
            <span className="dn-switch" aria-hidden="true" />
          </button>
          {conflict && (
            <div className={styles.warn} role="status">
              <Info aria-hidden="true" />
              <span>{withGwaWa(conflict)} 모양·색이 같아 지도에서 구분되지 않습니다.</span>
            </div>
          )}
        </div>
      </div>
    );
  }

  return null;
}

/** Desktop style popover anchored 8px to the left of LayerPanel, aligned with the clicked row. */
export default function LayerStylePopover({
  target,
  anchorTop,
  layerStyles,
  layers,
  dongSequential = false,
  onChange,
  onResetTarget,
  onClose,
}: {
  target: StyleTargetKey;
  anchorTop: number;
  layerStyles: LayerStyles;
  layers: LayerState;
  dongSequential?: boolean;
  onChange: (next: LayerStyles) => void;
  onResetTarget: (target: StyleTargetKey) => void;
  onClose: () => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(anchorTop);
  const meta = TARGET_META[target];
  const isDefault = isDefaultLayerStyle(layerStyles, target);

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const clamp = () => {
      const vh = window.innerHeight;
      const h = el.offsetHeight;
      setTop(Math.max(14, Math.min(anchorTop, vh - h - 14)));
    };
    clamp();
    const ro = new ResizeObserver(clamp);
    ro.observe(el);
    window.addEventListener("resize", clamp);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", clamp);
    };
  }, [anchorTop, target]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const onPointer = (e: PointerEvent) => {
      const node = e.target as Element | null;
      if (!node) return;
      if (rootRef.current?.contains(node)) return;
      if (node.closest("[data-style-trigger]")) return;
      onClose();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer, true);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer, true);
    };
  }, [onClose]);

  return (
    <div
      ref={rootRef}
      className={`${styles.popover} dn-raised`}
      style={{ top }}
      role="dialog"
      aria-label={`${meta.title} 스타일`}
    >
      <div className={styles.head}>
        <h4>
          {meta.title}
          <small>{meta.section}</small>
        </h4>
        {!isDefault && (
          <button
            type="button"
            className={styles.reset}
            onClick={() => onResetTarget(target)}
          >
            기본값
          </button>
        )}
        <button type="button" className="dn-iconbtn" aria-label="스타일 닫기" onClick={onClose}>
          <X aria-hidden="true" />
        </button>
      </div>
      <LayerStyleContent
        target={target}
        layerStyles={layerStyles}
        layers={layers}
        dongSequential={dongSequential}
        onChange={onChange}
      />
    </div>
  );
}
