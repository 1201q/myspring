import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { ScanLine } from "lucide-react";
import MapCard from "../../ui/MapCard";
import { useFillCard } from "../useFillCard";
import type {
  ExpressionSpecification,
  FilterSpecification,
  Map as LibreMap,
  MapSourceDataEvent,
} from "maplibre-gl";
import { ensurePmtilesProtocol, pmtilesSourceUrl } from "../../lib/pmtilesProtocol";
import type { Theme } from "../../lib/theme";
import { areaFillAnchor } from "../areaLayers";
import Toast from "../../ui/Toast";
import { Note, Source, StatHead, When } from "../../ui/StatParts";
import parts from "../../ui/StatParts.module.css";

export const LAND_ZONES_SOURCE = "national-land-zones";
const FILL_LAYER = "national-land-zones-fill";
const PMTILES_PATH = "/data/land-zones/korea-20261111/land-zones.pmtiles";
const OPACITY = {
  dark: { normal: 0.3, muted: 0.17 },
  light: { normal: 0.42, muted: 0.24 },
};
const SOURCE_URL = "https://www.eum.go.kr/web/op/sv/svItemDet.jsp?dataCd=004&dataTypeCd=SHP";
const KINDS = [
  { key: "residential", label: "주거지역", color: "#e6c84c" },
  { key: "commercial", label: "상업지역", color: "#e35d75" },
  { key: "industrial", label: "공업지역", color: "#8b75d9" },
  { key: "green", label: "녹지지역", color: "#4fa86e" },
  { key: "management", label: "관리지역", color: "#b89a70" },
  { key: "agriculture", label: "농림지역", color: "#a6b865" },
  { key: "conservation", label: "자연환경보전지역", color: "#428a62" },
  { key: "other", label: "도시지역(세부 분류 없음)", color: "#8e8e98" },
] as const;
const [FIRST_KIND, ...OTHER_KINDS] = KINDS;
const FILL: ExpressionSpecification = [
  "match",
  ["get", "kind"],
  FIRST_KIND.key,
  FIRST_KIND.color,
  ...OTHER_KINDS.flatMap(({ key, color }) => [key, color]),
  "transparent",
];

type Props = {
  theme: Theme;
  muted: boolean;
  pointActive: boolean;
  map: LibreMap | null;
  regionId: string;
  areaCode: string | null;
  dock: HTMLDivElement | null;
  opacity?: number;
};
type LoadState = { request: string; status: "shown" | "empty" | "failed" };

export default function LandZonesOverlay({
  theme,
  muted,
  map,
  regionId,
  areaCode,
  dock,
  pointActive,
  opacity: styleOpacity = 0.5,
}: Props) {
  const [attempt, setAttempt] = useState(0);
  const [load, setLoad] = useState<LoadState | null>(null);
  const request = `${regionId}/${areaCode ?? "overview"}/${attempt}`;
  const status = load?.request === request ? load.status : "loading";

  const filter = useMemo<FilterSpecification>(() => {
    if (areaCode) {
      return ["any", ["==", ["get", "area"], areaCode], ["==", ["get", "parent"], areaCode]];
    }
    return ["==", ["get", "region"], regionId];
  }, [regionId, areaCode]);

  // Mount PMTiles vector source + single `zones` layer once (only re-mounted on retry via `attempt`)
  useEffect(() => {
    if (!map) return;
    ensurePmtilesProtocol();
    const url = pmtilesSourceUrl(PMTILES_PATH);
    if (!map.getSource(LAND_ZONES_SOURCE)) {
      map.addSource(LAND_ZONES_SOURCE, {
        type: "vector",
        url,
        attribution: `용도지역: <a href="${SOURCE_URL.replace("&", "&amp;")}" target="_blank" rel="noreferrer">국토교통부 · 토지이음</a>`,
      });
    }
    if (!map.getLayer(FILL_LAYER)) {
      map.addLayer(
        {
          id: FILL_LAYER,
          source: LAND_ZONES_SOURCE,
          "source-layer": "zones",
          type: "fill",
          filter,
          paint: { "fill-color": FILL, "fill-opacity": 0 },
        },
        areaFillAnchor(map.getStyle().layers),
      );
    }
    return () => {
      if (map.getLayer(FILL_LAYER)) map.removeLayer(FILL_LAYER);
      if (map.getSource(LAND_ZONES_SOURCE)) map.removeSource(LAND_ZONES_SOURCE);
    };
    // `filter` is updated dynamically by the dedicated effect below without re-adding source/layer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, attempt]);

  // Update scope filter & load state cleanly on region/area change
  useEffect(() => {
    if (!map) return;
    if (map.getLayer(FILL_LAYER)) {
      map.setFilter(FILL_LAYER, filter);
    }

    const markShown = () => {
      if (map.isSourceLoaded(LAND_ZONES_SOURCE)) {
        setLoad({ request, status: "shown" });
      }
    };
    const onSourceData = (event: MapSourceDataEvent) => {
      if (event.sourceId === LAND_ZONES_SOURCE && event.isSourceLoaded) {
        setLoad({ request, status: "shown" });
      }
    };
    const onError = (event: object) => {
      if ("sourceId" in event && event.sourceId === LAND_ZONES_SOURCE) {
        setLoad({ request, status: "failed" });
      }
    };

    markShown();
    map.on("sourcedata", onSourceData);
    map.on("error", onError);
    return () => {
      map.off("sourcedata", onSourceData);
      map.off("error", onError);
    };
  }, [map, filter, request]);

  useEffect(() => {
    if (status === "shown" && map?.getLayer(FILL_LAYER)) {
      const ratio = styleOpacity / 0.5;
      const base = OPACITY[theme][muted ? "muted" : "normal"];
      map.setPaintProperty(FILL_LAYER, "fill-opacity", Math.min(1, base * ratio));
    }
  }, [map, status, theme, muted, styleOpacity]);

  const { card, close } = useFillCard(map, FILL_LAYER, "kind", status === "shown" && !pointActive);
  const zone = KINDS.find(({ key }) => key === card?.value);
  return (
    <>
      {card && zone && (
        <MapCard
          icon={ScanLine}
          layer="용도지역 · 2026.11.11"
          title={zone.label}
          swatch={zone.color}
          point={card.point}
          pinned={card.pinned}
          onClose={close}
        />
      )}
      {dock &&
        createPortal(
          <div className={parts.stack}>
            <StatHead
              title="용도지역"
              when={<When label="" value="2026.11.11" />}
              details={
                <>
                  <p>재생 기간과 관계없이 같은 경계를 표시합니다.</p>
                  <p>지도 표시를 위해 도시계획 지정 경계를 단순화했습니다.</p>
                  <Source label="국토교통부 · 토지이음" href={SOURCE_URL} />
                </>
              }
            />
            {status === "loading" && <p role="status">용도지역을 불러오는 중…</p>}
            {status === "empty" && (
              <Note>선택 지역에 표시할 용도지역 자료가 없습니다.</Note>
            )}
            {status === "failed" && (
              <Toast onRetry={() => setAttempt((value) => value + 1)}>
                용도지역을 불러오지 못했습니다.
              </Toast>
            )}
            <div className="dn-cats" aria-label="용도지역 범례">
              {KINDS.map(({ key, color, label }) => (
                <span key={key} className={zone?.key === key ? "is-hi" : undefined}>
                  <i style={{ backgroundColor: color }} aria-hidden="true" />
                  {key === "other" ? "도시지역(미분류)" : label}
                </span>
              ))}
            </div>
          </div>,
          dock,
        )}
    </>
  );
}
