import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Map as MapLibreMap } from "maplibre-gl";
import type { FeatureCollection, Point } from "geojson";
import { fetchJson } from "../../lib/fetchJson";
import { MAP_PALETTE } from "../../lib/theme";
import type { Theme } from "../../lib/theme";
import { ContextKey, Note, Source, StatHead, When, ZoomHint } from "../../ui/StatParts";
import parts from "../../ui/StatParts.module.css";
import dockStyles from "../../ui/DockContent.module.css";

const sourceId = "bus-stops";
const labelId = "bus-stop-names";
const iconId = "bus-stop-square";

/** A 6×6 rounded square in `stop` with a 1.5px `map-land` rim, drawn at 2× for sharp edges. */
function stopIcon(theme: Theme) {
  const palette = MAP_PALETTE[theme];
  const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [fill, rim] = [hex(palette.stopHex), palette.mapLand];
  const size = 18,
    inner = 3,
    corner = 3;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      // Distance outside a rounded square of half-size 9 (outer) / 6 (inner fill).
      const out = (half: number, r: number) => {
        const dx = Math.max(Math.abs(x + 0.5 - size / 2) - (half - r), 0);
        const dy = Math.max(Math.abs(y + 0.5 - size / 2) - (half - r), 0);
        return Math.hypot(dx, dy) - r;
      };
      const o = out(size / 2, corner + inner),
        i = out(size / 2 - inner, corner);
      const color = i <= 0 ? fill : o <= 0 ? rim : null;
      if (!color) continue;
      data.set([...color, 255], (y * size + x) * 4);
    }
  return { width: size, height: size, data };
}
const base = "/data/bus-stops";
type Snapshot = { date: string; stops: [number, number, string][] };
type Result = { region: string; count: number; date: string } | { region: string; error: string };

export default function BusStopOverlay({
  map,
  region,
  dock,
  theme,
}: {
  map: MapLibreMap | null;
  region: string;
  dock: HTMLElement | null;
  theme: Theme;
}) {
  const [result, setResult] = useState<Result | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [zoom, setZoom] = useState<number | null>(null);
  useEffect(() => {
    if (!map) return;
    const update = () => setZoom(map.getZoom());
    update();
    map.on("zoomend", update);
    return () => {
      map.off("zoomend", update);
    };
  }, [map]);
  // Layers are built once per region; the current theme is read from here, and a theme switch
  // only recolours them (below), so the stops are not downloaded again.
  const themeRef = useRef(theme);
  useEffect(() => {
    themeRef.current = theme;
    if (!map) return;
    if (map.hasImage(iconId)) map.updateImage(iconId, stopIcon(theme));
    if (map.getLayer(labelId)) {
      map.setPaintProperty(labelId, "text-color", MAP_PALETTE[theme].mapLabelHex);
      map.setPaintProperty(labelId, "text-halo-color", MAP_PALETTE[theme].mapLandHex);
    }
  }, [map, theme, result]);

  useEffect(() => {
    if (!map) return;
    const controller = new AbortController();
    fetchJson<Snapshot>(`${base}/${encodeURIComponent(region)}.json`, {
      signal: controller.signal,
      timeout: 15_000,
      error: "버스정류장 자료를 불러오지 못했습니다.",
    })
      .then(({ date, stops }) => {
        if (controller.signal.aborted) return;
        const data: FeatureCollection<Point> = {
          type: "FeatureCollection",
          features: stops.map(([lng, lat, name]) => ({
            type: "Feature",
            geometry: { type: "Point", coordinates: [lng, lat] },
            properties: { name },
          })),
        };
        map.addSource(sourceId, {
          type: "geojson",
          data,
          attribution: `버스정류장 · <a href="https://www.data.go.kr/data/15067528/fileData.do" target="_blank" rel="noopener noreferrer">국토교통부</a> (${date})`,
        });
        const before = map.getStyle().layers.find((layer) => layer.type === "symbol")?.id;
        if (!map.hasImage(iconId))
          map.addImage(iconId, stopIcon(themeRef.current), { pixelRatio: 2 });
        map.addLayer(
          {
            id: sourceId,
            type: "symbol",
            source: sourceId,
            minzoom: 13,
            layout: {
              "icon-image": iconId,
              "icon-size": ["interpolate", ["linear"], ["zoom"], 13, 0.75, 17, 1.25],
              "icon-allow-overlap": true,
              "icon-ignore-placement": true,
            },
          },
          before,
        );
        map.addLayer({
          id: labelId,
          type: "symbol",
          source: sourceId,
          minzoom: 16,
          layout: {
            "text-field": ["get", "name"],
            "text-font": ["Noto Sans Regular"],
            "text-size": 11,
            "text-anchor": "top",
            "text-offset": [0, 0.65],
          },
          paint: {
            "text-color": MAP_PALETTE[themeRef.current].mapLabelHex,
            "text-halo-color": MAP_PALETTE[themeRef.current].mapLandHex,
            "text-halo-width": 1.3,
          },
        });
        setResult({ region, count: stops.length, date });
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          removeLayers();
          setResult({ region, error: "버스정류장 자료를 불러오지 못했습니다." });
        }
      });

    function removeLayers() {
      for (const id of [labelId, sourceId]) if (map?.getLayer(id)) map.removeLayer(id);
      if (map?.getSource(sourceId)) map.removeSource(sourceId);
    }

    return () => {
      controller.abort();
      removeLayers();
    };
  }, [map, region, attempt]);

  if (!dock) return null;
  const current = result?.region === region ? result : null;
  return createPortal(
    <div className={parts.stack}>
      <StatHead
        title="버스정류장"
        when={
          current && !("error" in current) ? (
            <When label="수집" value={current.date.replaceAll("-", ".")} />
          ) : undefined
        }
      />
      <ContextKey items={["stop"]} />
      {!current ? (
        <p role="status">버스정류장 자료를 불러오는 중…</p>
      ) : "error" in current ? (
        <p className={dockStyles["dock-error"]} role="alert">
          {current.error}
          <button
            type="button"
            onClick={() => {
              setResult(null);
              setAttempt((value) => value + 1);
            }}
          >
            다시 시도
          </button>
        </p>
      ) : (
        <>
          <p className={parts.note}>
            수록 정류장 <b className="dn-num">{current.count.toLocaleString("ko-KR")}</b>곳
          </p>
          {zoom !== null && zoom < 13 ? (
            <ZoomHint onZoom={() => map?.easeTo({ zoom: 13, duration: 400 })}>
              정류장은 줌 13, 이름은 16부터 보입니다 · 지금{" "}
              <b className="dn-num">{zoom.toFixed(1)}</b>
            </ZoomHint>
          ) : (
            <Note>이름은 줌 16부터 보입니다.</Note>
          )}
        </>
      )}
      <Source
        label="국토교통부 TAGO 연계 자료"
        href="https://www.data.go.kr/data/15067528/fileData.do"
      />
    </div>,
    dock,
  );
}
