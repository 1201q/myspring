import { useId } from "react";
import { bizPalette, dongPalette, statPalette } from "./palettes";
import {
  BIZ_SIZE_SCALE,
  MARK_COLORS,
  POI_SHAPES,
  POI_SIZE_SCALE,
  SIZE_OPTIONS,
  formatOpacityPct,
  isPoiTarget,
} from "./layerStyles";
import type { LayerStyles, PoiShape, PoiStyleKey, StyleTargetKey } from "./layerStyles";
import styles from "./LayerStylePreview.module.css";

// 12 interlocking organic dong polygons covering 384x96.
const DONG_POLYS = [
  "0,0 64,0 56,34 26,44 0,34",
  "64,0 132,0 124,28 96,42 56,34",
  "132,0 198,0 192,36 154,44 124,28",
  "198,0 264,0 256,32 222,44 192,36",
  "264,0 326,0 318,38 282,42 256,32",
  "326,0 384,0 384,42 346,48 318,38",
  "0,34 26,44 56,34 68,66 44,96 0,96",
  "56,34 96,42 124,28 134,64 102,96 44,96 68,66",
  "124,28 154,44 192,36 196,68 168,96 102,96 134,64",
  "192,36 222,44 256,32 264,66 232,96 168,96 196,68",
  "256,32 282,42 318,38 324,72 294,96 232,96 264,66",
  "318,38 346,48 384,42 384,96 294,96 324,72",
];

// Diverging ramp indices [neg-3..pos-3] across the 12 dong polygons.
const DONG_DIV_IDX = [5, 6, 4, 2, 1, 0, 3, 5, 4, 2, 1, 3];
// Sequential ramp indices [0..4] across the 12 dong polygons.
const DONG_SEQ_IDX = [2, 4, 3, 1, 2, 0, 1, 3, 4, 2, 3, 1];

const ZONE_FILLS = [
  "var(--zone-residential)",
  "var(--zone-commercial)",
  "var(--zone-residential)",
  "var(--zone-green)",
  "var(--zone-conservation)",
  "var(--zone-management)",
  "var(--zone-industrial)",
  "var(--zone-residential)",
  "var(--zone-commercial)",
  "var(--zone-green)",
  "var(--zone-agriculture)",
  "var(--zone-residential)",
];

// Contiguous 16x16 square grid (24 cols x 6 rows = 384x96).
// -1 represents uninhabited / river / mountain voids so the basemap peeks through naturally.
const CELL = 16;
const GRID_MATRIX: number[][] = [
  [1, 2, 3, 2, 1, -1, 1, 2, 3, 4, 3, 2, 1, -1, -1, 1, 2, 3, 3, 2, 1, 0, 1, 2],
  [2, 3, 4, 3, 2, 1, -1, 1, 3, 4, 4, 3, 2, 1, -1, 1, 2, 4, 4, 3, 2, 1, 1, 2],
  [1, 2, 3, 3, 2, 1, 0, 2, 2, 3, 3, 2, 1, -1, 0, 2, 3, 4, 3, 3, 2, 1, 0, 1],
  [0, 1, 2, 2, -1, -1, 1, 2, 3, 3, 2, 1, 0, 1, 2, 3, 3, 2, 2, 1, -1, -1, 0, 1],
  [-1, 0, 1, -1, -1, 1, 2, 3, 4, 3, 2, 1, 1, 2, 3, 4, 3, 2, 1, 0, -1, 0, 1, 2],
  [0, 1, 1, 0, 1, 2, 3, 4, 3, 2, 1, 0, 2, 3, 4, 3, 2, 1, 0, -1, 0, 1, 2, 1],
];

const GRID_CELLS = GRID_MATRIX.flatMap((row, r) =>
  row
    .map((step, c) => (step >= 0 ? { x: c * CELL, y: r * CELL, step } : null))
    .filter((cell): cell is { x: number; y: number; step: number } => cell !== null),
);

const BIZ_OPEN_PTS: [number, number][] = [
  [68, 38],
  [104, 54],
  [142, 34],
  [172, 60],
  [204, 42],
  [234, 66],
  [262, 36],
  [302, 52],
  [158, 76],
];

const BIZ_CLOSE_PTS: [number, number][] = [
  [88, 68],
  [124, 36],
  [184, 38],
  [218, 58],
  [248, 48],
  [282, 68],
  [324, 38],
];

const POI_SAMPLES: Record<PoiStyleKey, { x: number; y: number; name: string }[]> = {
  schools: [
    { x: 92, y: 44, name: "역삼초" },
    { x: 192, y: 50, name: "서울고" },
    { x: 292, y: 42, name: "한국대" },
  ],
  hospitals: [
    { x: 92, y: 44, name: "서울병원" },
    { x: 192, y: 50, name: "중앙의료원" },
    { x: 292, y: 42, name: "강남병원" },
  ],
  markets: [
    { x: 92, y: 44, name: "중앙시장" },
    { x: 192, y: 50, name: "남부시장" },
    { x: 292, y: 42, name: "전통시장" },
  ],
  culture: [
    { x: 92, y: 44, name: "시립미술관" },
    { x: 192, y: 50, name: "문화회관" },
    { x: 292, y: 42, name: "구립도서관" },
  ],
};

function PoiGlyph({ shape, color }: { shape: PoiShape; color: string }) {
  switch (shape) {
    case "circle":
      return <circle cx="7" cy="7" r="5.5" fill={color} />;
    case "rounded":
      return <rect x="1.75" y="1.75" width="10.5" height="10.5" rx="3" fill={color} />;
    case "square":
      return <rect x="2" y="2" width="10" height="10" rx="1.4" fill={color} />;
    case "diamond":
      return <polygon points="7,1.2 12.8,7 7,12.8 1.2,7" fill={color} />;
    case "triangle":
      return <polygon points="7,1.6 12.8,12 1.2,12" fill={color} />;
    case "inverted":
      return <polygon points="1.2,2.2 12.8,2.2 7,12.4" fill={color} />;
    case "pentagon":
      return <polygon points="7,1.3 12.6,5.4 10.5,12.1 3.5,12.1 1.4,5.4" fill={color} />;
    case "hexagon":
      return <polygon points="7,1.2 12.2,4.1 12.2,9.9 7,12.8 1.8,9.9 1.8,4.1" fill={color} />;
    case "star":
      return (
        <polygon
          points="7,1.1 8.75,4.7 12.7,5.25 9.8,8.05 10.5,12 7,10.1 3.5,12 4.2,8.05 1.3,5.25 5.25,4.7"
          fill={color}
        />
      );
    case "plus":
      return (
        <path
          d="M5.1,1.6 H8.9 V5.1 H12.4 V8.9 H8.9 V12.4 H5.1 V8.9 H1.6 V5.1 H5.1 Z"
          fill={color}
        />
      );
  }
}

function BasemapGround() {
  return (
    <g aria-hidden="true">
      <rect width="384" height="96" fill="var(--map-land)" />
      {/* Urban city blocks so transparency changes clearly reveal basemap texture */}
      <rect x="16" y="10" width="46" height="22" rx="2" fill="var(--map-block)" />
      <rect x="94" y="8" width="58" height="26" rx="2" fill="var(--map-block)" />
      <rect x="196" y="10" width="54" height="24" rx="2" fill="var(--map-block)" />
      <rect x="294" y="12" width="56" height="22" rx="2" fill="var(--map-block)" />
      <rect x="28" y="54" width="52" height="28" rx="2" fill="var(--map-block)" />
      <rect x="118" y="54" width="58" height="26" rx="2" fill="var(--map-block)" />
      <rect x="214" y="56" width="52" height="24" rx="2" fill="var(--map-block)" />
      <path d="M292,58 L370,52 L376,88 L298,90 Z" fill="var(--map-park)" />
    </g>
  );
}

function BasemapRoadsAndWater({ muted = false }: { muted?: boolean }) {
  return (
    <g aria-hidden="true" opacity={muted ? 0.55 : 0.9}>
      {/* Gentle river curve */}
      <path
        d="M-8,82 C68,68 142,88 228,74 C288,64 334,74 392,62"
        fill="none"
        stroke="var(--map-water)"
        strokeWidth="9"
        strokeLinecap="round"
      />
      {/* Minor streets */}
      <path
        d="M82,-4 L66,100 M182,-4 L198,100 M284,-4 L272,100 M-4,24 L388,28"
        fill="none"
        stroke="var(--map-road)"
        strokeWidth="1.4"
      />
      {/* Major arterial roads with casing */}
      <path
        d="M-4,46 C114,40 242,52 388,42 M136,-4 L156,100"
        fill="none"
        stroke="var(--map-road-casing)"
        strokeWidth="4.2"
      />
      <path
        d="M-4,46 C114,40 242,52 388,42 M136,-4 L156,100"
        fill="none"
        stroke="var(--map-road-major)"
        strokeWidth="2.4"
      />
    </g>
  );
}

function SquareGridLayer({ vars, opacity }: { vars: readonly string[]; opacity: number }) {
  return (
    <g opacity={opacity}>
      {GRID_CELLS.map((cell, i) => (
        <rect
          key={i}
          x={cell.x}
          y={cell.y}
          width={CELL}
          height={CELL}
          fill={vars[cell.step]}
          stroke="var(--map-land)"
          strokeOpacity="0.16"
          strokeWidth="0.4"
          className={styles.fillPoly}
        />
      ))}
    </g>
  );
}

function summaryText(
  target: StyleTargetKey,
  layerStyles: LayerStyles,
  dongSequential: boolean,
): string {
  if (target === "dong") {
    const cur = layerStyles.dong;
    const pal = dongSequential
      ? statPalette(cur.statPalette).label
      : dongPalette(cur.palette).label.split(" ")[0];
    return `${pal} · ${formatOpacityPct(cur.opacity)}`;
  }
  if (target === "population" || target === "landPrice") {
    const cur = layerStyles[target];
    return `${statPalette(cur.palette).label} · ${formatOpacityPct(cur.opacity)}`;
  }
  if (target === "landZones" || target === "elevation") {
    return `투명도 ${formatOpacityPct(layerStyles[target].opacity)}`;
  }
  if (target === "biz") {
    const cur = layerStyles.biz;
    if (!cur.showOpen && !cur.showClose) return "숨김";
    const size = SIZE_OPTIONS.find((s) => s.key === cur.size)?.label ?? "보통";
    return `${cur.palette === "safe" ? "색약 안전" : "기본"} · ${size}`;
  }
  const cur = layerStyles[target];
  const shape = POI_SHAPES.find((s) => s.key === cur.shape)?.label ?? "원";
  const size = SIZE_OPTIONS.find((s) => s.key === cur.size)?.label ?? "보통";
  return `${shape} · ${size}`;
}

export default function LayerStylePreview({
  target,
  layerStyles,
  dongSequential = false,
}: {
  target: StyleTargetKey;
  layerStyles: LayerStyles;
  dongSequential?: boolean;
}) {
  const uid = useId();
  const leftClipId = `${uid}-pop-left`;
  const rightClipId = `${uid}-pop-right`;
  const summary = summaryText(target, layerStyles, dongSequential);

  const renderOverlay = () => {
    if (target === "dong") {
      const cur = layerStyles.dong;
      const vars = dongSequential
        ? statPalette(cur.statPalette).vars
        : dongPalette(cur.palette).vars;
      const indices = dongSequential ? DONG_SEQ_IDX : DONG_DIV_IDX;
      return (
        <>
          <g opacity={cur.opacity}>
            {DONG_POLYS.map((points, i) => (
              <polygon
                key={i}
                points={points}
                fill={vars[indices[i]]}
                stroke="var(--map-land)"
                strokeWidth="1.2"
                className={styles.fillPoly}
              />
            ))}
          </g>
          <BasemapRoadsAndWater muted />
          <g aria-hidden="true">
            <text x="94" y="24" textAnchor="middle" className={styles.mapLabel}>
              서초동
            </text>
            <text x="162" y="68" textAnchor="middle" className={styles.mapLabel}>
              역삼동
            </text>
            <text x="232" y="26" textAnchor="middle" className={styles.mapLabel}>
              논현동
            </text>
            <text x="336" y="72" textAnchor="middle" className={styles.mapLabel}>
              삼성동
            </text>
          </g>
        </>
      );
    }

    if (target === "population") {
      const cur = layerStyles.population;
      const vars = statPalette(cur.palette).vars;
      return (
        <>
          <defs>
            <clipPath id={leftClipId}>
              <rect x="0" y="0" width="192" height="96" />
            </clipPath>
            <clipPath id={rightClipId}>
              <rect x="192" y="0" width="192" height="96" />
            </clipPath>
          </defs>
          {/* Left half: 행정동 choropleth */}
          <g clipPath={`url(#${leftClipId})`} opacity={cur.opacity}>
            {DONG_POLYS.map((points, i) => (
              <polygon
                key={i}
                points={points}
                fill={vars[DONG_SEQ_IDX[i]]}
                stroke="var(--map-land)"
                strokeWidth="1.2"
                className={styles.fillPoly}
              />
            ))}
          </g>
          {/* Right half: 격자 contiguous square grid */}
          <g clipPath={`url(#${rightClipId})`}>
            <SquareGridLayer vars={vars} opacity={cur.opacity} />
          </g>
          <BasemapRoadsAndWater muted />
          {/* Crisp center split divider */}
          <line
            x1="192"
            y1="0"
            x2="192"
            y2="96"
            stroke="var(--map-halo)"
            strokeOpacity="0.7"
            strokeWidth="1.5"
            aria-hidden="true"
          />
          <line
            x1="192"
            y1="0"
            x2="192"
            y2="96"
            stroke="var(--ink-subtle)"
            strokeOpacity="0.35"
            strokeWidth="0.75"
            aria-hidden="true"
          />
        </>
      );
    }

    if (target === "landPrice") {
      const cur = layerStyles.landPrice;
      const vars = statPalette(cur.palette).vars;
      return (
        <>
          <SquareGridLayer vars={vars} opacity={cur.opacity} />
          <BasemapRoadsAndWater muted />
        </>
      );
    }

    if (target === "landZones") {
      const cur = layerStyles.landZones;
      return (
        <>
          <g opacity={cur.opacity}>
            {DONG_POLYS.map((points, i) => (
              <polygon
                key={i}
                points={points}
                fill={ZONE_FILLS[i]}
                stroke="var(--map-land)"
                strokeWidth="1"
                className={styles.fillPoly}
              />
            ))}
          </g>
          <BasemapRoadsAndWater muted />
        </>
      );
    }

    if (target === "elevation") {
      const opacity = layerStyles.elevation.opacity;
      const shadeOpacity = Math.min(0.45, 0.24 * (opacity / 0.75));
      return (
        <>
          {/* Color-relief elevation bands: lowland (terrain-0) up to peak (terrain-5) */}
          <g opacity={opacity} className={styles.fillPoly}>
            <rect width="384" height="96" fill="var(--terrain-0)" />
            <path
              d="M-8,68 C58,46 112,58 178,36 C246,14 308,28 392,12 L392,96 L-8,96 Z"
              fill="var(--terrain-1)"
            />
            <path
              d="M36,96 C82,54 138,48 198,28 C260,8 320,22 392,20 L392,96 Z"
              fill="var(--terrain-2)"
            />
            <path
              d="M102,96 C140,56 186,44 238,28 C284,14 332,34 392,38 L392,96 Z"
              fill="var(--terrain-3)"
            />
            <path
              d="M168,96 C196,62 224,46 262,36 C298,26 332,48 368,96 Z"
              fill="var(--terrain-4)"
            />
            <path
              d="M218,96 C234,72 250,58 270,52 C288,46 306,66 320,96 Z"
              fill="var(--terrain-5)"
            />
          </g>
          {/* Subtle hillshade relief & contour lines */}
          <g aria-hidden="true" opacity={shadeOpacity}>
            <path
              d="M-8,68 C58,46 112,58 178,36 C246,14 308,28 392,12"
              fill="none"
              stroke="#000"
              strokeWidth="0.9"
            />
            <path
              d="M102,96 C140,56 186,44 238,28 C284,14 332,34 392,38"
              fill="none"
              stroke="#000"
              strokeWidth="0.9"
            />
            <path
              d="M168,96 C196,62 224,46 262,36 C298,26 332,48 368,96"
              fill="none"
              stroke="#fff"
              strokeWidth="0.8"
              opacity="0.45"
            />
          </g>
          <BasemapRoadsAndWater muted />
        </>
      );
    }

    if (target === "biz") {
      const cur = layerStyles.biz;
      const { openVar, closeVar } = bizPalette(cur.palette);
      const r = 4.2 * BIZ_SIZE_SCALE[cur.size];
      return (
        <>
          <BasemapRoadsAndWater />
          <g aria-hidden="true">
            {cur.showOpen &&
              BIZ_OPEN_PTS.map(([cx, cy], i) => (
                <circle
                  key={`o-${i}`}
                  cx={cx}
                  cy={cy}
                  r={r}
                  fill={openVar}
                  stroke="var(--map-land)"
                  strokeWidth="1.2"
                />
              ))}
            {cur.showClose &&
              BIZ_CLOSE_PTS.map(([cx, cy], i) => (
                <circle
                  key={`c-${i}`}
                  cx={cx}
                  cy={cy}
                  r={r}
                  fill="none"
                  stroke={closeVar}
                  strokeWidth="1.8"
                />
              ))}
          </g>
        </>
      );
    }

    if (isPoiTarget(target)) {
      const cur = layerStyles[target];
      const colorVar = MARK_COLORS.find((c) => c.key === cur.color)?.cssVar ?? "var(--mark-blue)";
      const scale = POI_SIZE_SCALE[cur.size];
      const iconSize = Math.round(14 * scale);
      const half = iconSize / 2;
      const samples = POI_SAMPLES[target];
      return (
        <>
          <BasemapRoadsAndWater />
          <g aria-hidden="true">
            {samples.map((pt) => (
              <g key={pt.name}>
                <circle cx={pt.x} cy={pt.y} r={half + 2} fill="var(--map-halo)" opacity="0.85" />
                <svg
                  x={pt.x - half}
                  y={pt.y - half}
                  width={iconSize}
                  height={iconSize}
                  viewBox="0 0 14 14"
                >
                  <PoiGlyph shape={cur.shape} color={colorVar} />
                </svg>
                {cur.showLabel && (
                  <text
                    x={pt.x}
                    y={pt.y + half + 11}
                    textAnchor="middle"
                    className={styles.poiLabel}
                  >
                    {pt.name}
                  </text>
                )}
              </g>
            ))}
          </g>
        </>
      );
    }

    return <BasemapRoadsAndWater />;
  };

  const bizHidden = target === "biz" && !layerStyles.biz.showOpen && !layerStyles.biz.showClose;

  return (
    <div className={styles.wrap} role="img" aria-label={`지도 스타일 미리보기: ${summary}`}>
      <svg
        className={styles.svg}
        viewBox="2 2 380 92"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <BasemapGround />
        {renderOverlay()}
      </svg>
      <div className={styles.badgeRow} aria-hidden="true">
        <span className={`${styles.badge} ${styles.badgeMuted}`}>미리보기</span>
        <span className={`${styles.badge} dn-num`}>{summary}</span>
      </div>
      {target === "population" && (
        <div className={styles.splitRow} aria-hidden="true">
          <span className={styles.splitTag}>행정동</span>
          <span className={styles.splitTag}>격자</span>
        </div>
      )}
      {bizHidden && (
        <span className={styles.emptyPill} aria-hidden="true">
          표시할 점 없음
        </span>
      )}
    </div>
  );
}
