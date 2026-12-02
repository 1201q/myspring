import dockStyles from "../../ui/DockContent.module.css";
import type { MapPalette } from "../../lib/theme";
import styles from "../population/PopulationPanel.module.css";
import {
  formatSgisValue,
  sgisBins,
  sgisColors,
  SGIS_GRID_SCALES,
  SGIS_METRICS,
  useSgisGrid,
} from "./sgisGrid";
import type { SgisGridScale, SgisMetric, SgisMode } from "./sgisGrid";

export default function SgisGridPanel({
  years,
  mode,
  meters,
  minZoom,
  zoomRequired,
  selectMeters,
  selectMode,
  boundaryDate,
  year,
  metric,
  setMetric,
  metrics,
  selectYear,
  grid,
  error,
  retry,
  palette,
}: ReturnType<typeof useSgisGrid> & { palette: MapPalette }) {
  const bins = sgisBins(mode, metric, meters);
  const colors = sgisColors(bins, palette);
  return (
    <div className={styles.panel}>
      <label className={styles.control}>
        지도 단위
        <select value={mode} onChange={(event) => selectMode(event.target.value as SgisMode)}>
          <option value="dong">행정동</option>
          <option value="grid">격자</option>
        </select>
      </label>
      {mode === "grid" && (
        <label className={styles.control}>
          격자 해상도
          <select
            value={meters}
            onChange={(event) => selectMeters(Number(event.target.value) as SgisGridScale)}
          >
            {Object.entries(SGIS_GRID_SCALES).map(([value, scale]) => (
              <option key={value} value={value}>
                {scale.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {metrics.length > 1 && (
        <label className={styles.control}>
          표시 지표
          <select value={metric} onChange={(event) => setMetric(event.target.value as SgisMetric)}>
            {metrics.map((value) => (
              <option key={value} value={value}>
                {SGIS_METRICS[value].label}
              </option>
            ))}
          </select>
        </label>
      )}
      {years && years.length > 0 && (
        <label className={styles.control}>
          기준연도
          <select value={year ?? ""} onChange={(event) => selectYear(Number(event.target.value))}>
            {years.map((value) => (
              <option key={value} value={value}>
                {value}년
              </option>
            ))}
          </select>
        </label>
      )}
      <p className={styles.basis}>
        {mode === "dong"
          ? `SGIS 행정동${boundaryDate ? ` · ${boundaryDate} 경계` : ""}`
          : `SGIS ${SGIS_GRID_SCALES[meters].label} 격자 · ${SGIS_METRICS[metric].label}`}{" "}
        · 재생 기간과 독립
      </p>
      {error ? (
        <p className={dockStyles["dock-error"]} role="alert">
          SGIS 자료를 불러오지 못했습니다.
          <button type="button" onClick={retry}>
            재시도
          </button>
        </p>
      ) : years?.length === 0 ? (
        <p className={dockStyles["dock-hint"]} role="status">
          아직 적재된 SGIS 자료가 없습니다.
        </p>
      ) : zoomRequired ? (
        <p role="status">
          지도를 확대하면 {SGIS_GRID_SCALES[meters].label} 격자가 표시됩니다 (줌 {minZoom}부터).
        </p>
      ) : !grid ? (
        <p role="status">SGIS 자료를 불러오는 중…</p>
      ) : (
        <>
          <ul
            className={styles.labels}
            aria-label={`${SGIS_METRICS[metric].label} 범례`}
            style={{ listStyle: "none", padding: 0, flexWrap: "wrap", gap: 8 }}
          >
            {bins.map((minimum, index) => {
              const high = bins[index + 1];
              const [red, green, blue, alpha = 255] = colors[index];
              const label =
                high === undefined
                  ? `${formatSgisValue(minimum, metric)} 이상`
                  : index === 0
                    ? `${formatSgisValue(high, metric)} 미만`
                    : `${formatSgisValue(minimum, metric)} 이상 ~ ${formatSgisValue(high, metric)} 미만`;
              return (
                <li key={minimum}>
                  <span
                    aria-hidden="true"
                    style={{ color: `rgba(${red}, ${green}, ${blue}, ${alpha / 255})` }}
                  >
                    ■{" "}
                  </span>
                  {label}
                </li>
              );
            })}
          </ul>
          {mode === "grid" && (
            <p className={styles.basis}>
              공개 격자 수치는 통계 비밀보호를 위해 조정될 수 있습니다.
            </p>
          )}
        </>
      )}
      <a
        className={dockStyles["dock-note"]}
        href="https://sgis.mods.go.kr/view/pss/openDataIntrcn"
        target="_blank"
        rel="noreferrer"
      >
        출처 국가데이터처 SGIS
      </a>
    </div>
  );
}
