import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { FeatureCollection, MultiPolygon, Polygon } from "geojson";
import type { ExpressionSpecification, Map as LibreMap } from "maplibre-gl";
import { isFeatureCollection } from "../../lib/geo";
import { areaFillAnchor } from "../../lib/theme";
import Toast from "../../ui/Toast";
import { Note, Source, StatHead, When } from "../../ui/StatParts";
import parts from "../../ui/StatParts.module.css";
import styles from "./LandZonesOverlay.module.css";

const SOURCE = "national-land-zones";
const FILL_LAYER = "national-land-zones-fill";
const SOURCE_URL = "https://www.eum.go.kr/web/op/sv/svItemDet.jsp?dataCd=004&dataTypeCd=SHP";
const KINDS = [
  { key: "residential", label: "주거지역", color: "#699bea" },
  { key: "commercial", label: "상업지역", color: "#e99455" },
  { key: "industrial", label: "공업지역", color: "#a67fe0" },
  { key: "green", label: "녹지지역", color: "#65b87a" },
  { key: "management", label: "관리지역", color: "#bd976e" },
  { key: "agriculture", label: "농림지역", color: "#d3c85b" },
  { key: "conservation", label: "자연환경보전지역", color: "#58b9ba" },
  { key: "other", label: "도시지역(세부 분류 없음)", color: "#a0a9b6" },
] as const;
const [FIRST_KIND, ...OTHER_KINDS] = KINDS;
const FILL: ExpressionSpecification = [
  "match", ["get", "kind"], FIRST_KIND.key, FIRST_KIND.color,
  ...OTHER_KINDS.flatMap(({ key, color }) => [key, color]), "transparent",
];

type Kind = (typeof KINDS)[number]["key"];
type Zones = FeatureCollection<Polygon | MultiPolygon, { kind: Kind }>;
type Props = {
  map: LibreMap | null;
  regionId: string;
  areaCode: string | null;
  dock: HTMLDivElement | null;
};
type LoadState = { request: string; status: "shown" | "empty" | "failed" };

async function loadZones(file: string, signal: AbortSignal): Promise<Zones> {
  const response = await fetch(`/data/land-zones/korea-20261111/${file}?v=2`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
  });
  if (!response.ok) throw new Error("용도지역을 불러오지 못했습니다.");
  const buffer = await response.arrayBuffer();
  const signature = new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 2));
  // Some hosts may already serve these files with Content-Encoding: gzip.
  const data = signature[0] === 0x1f && signature[1] === 0x8b
    ? new Blob([buffer]).stream().pipeThrough(new DecompressionStream("gzip"))
    : buffer;
  return new Response(data).json();
}

export default function LandZonesOverlay({ map, regionId, areaCode, dock }: Props) {
  const [attempt, setAttempt] = useState(0);
  const [load, setLoad] = useState<LoadState | null>(null);
  const file = `${encodeURIComponent(regionId)}/${encodeURIComponent(areaCode ?? "overview")}.geojson.gz`;
  const request = `${file}/${attempt}`;
  const status = load?.request === request ? load.status : "loading";

  useEffect(() => {
    if (!map) return;
    const controller = new AbortController();
    async function showZones(map: LibreMap) {
      try {
        const zones = await loadZones(file, controller.signal);
        if (controller.signal.aborted) return;
        if (!isFeatureCollection(zones, ["Polygon", "MultiPolygon"], (p) =>
          KINDS.some(({ key }) => key === p?.kind),
        )) throw new Error("용도지역 데이터 형식이 올바르지 않습니다.");
        if (!zones.features.length) {
          setLoad({ request, status: "empty" });
          return;
        }

        map.addSource(SOURCE, {
          type: "geojson",
          data: zones,
          attribution: `용도지역: <a href="${SOURCE_URL.replace("&", "&amp;")}" target="_blank" rel="noreferrer">국토교통부 · 토지이음</a>`,
        });
        map.addLayer({
          id: FILL_LAYER,
          source: SOURCE,
          type: "fill",
          paint: { "fill-color": FILL, "fill-opacity": 0.48 },
        }, areaFillAnchor(map.getStyle().layers));
        setLoad({ request, status: "shown" });
      } catch {
        if (!controller.signal.aborted) setLoad({ request, status: "failed" });
      }
    }
    void showZones(map);
    return () => {
      controller.abort();
      if (map.getLayer(FILL_LAYER)) map.removeLayer(FILL_LAYER);
      if (map.getSource(SOURCE)) map.removeSource(SOURCE);
    };
  }, [map, file, request]);

  if (!dock) return null;
  return createPortal(
    <div className={parts.stack}>
      <StatHead title="도시계획 용도지역" when={<When label="자료 기준" value="2026.11.11" />} />
      {status === "loading" && <p role="status">용도지역을 불러오는 중…</p>}
      {status === "empty" && <p role="status">선택 지역에 표시할 용도지역 자료가 없습니다.</p>}
      {status === "failed" && (
        <Toast onRetry={() => setAttempt((value) => value + 1)}>용도지역을 불러오지 못했어요.</Toast>
      )}
      <ul className={styles.legend} aria-label="용도지역 범례">
        {KINDS.map(({ key, color, label }) => (
          <li key={key}>
            <i style={{ backgroundColor: color }} aria-hidden="true" />
            {label}
          </li>
        ))}
      </ul>
      <Note>도시계획 지정 경계를 지도 표시용으로 단순화했습니다. 시간 재생 중에도 지도 색은 고정됩니다.</Note>
      <Source label="국토교통부 · 토지이음" href={SOURCE_URL} />
    </div>,
    dock,
  );
}
