import { useState, useRef, useEffect } from "react";
import * as maplibregl from "maplibre-gl";
import mapWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { ELEVATION_SOURCE } from "../features/elevation/ElevationOverlay";
import { LAND_PRICE_SOURCES } from "../features/land-price/LandPriceOverlay";
import { LAND_ZONES_SOURCE } from "../features/land-zones/LandZonesOverlay";
import { SGIS_SOURCES } from "../features/sgis/sgisGrid";
import { ensurePmtilesProtocol } from "../lib/pmtilesProtocol";
import type { Theme } from "../lib/theme";

maplibregl.setWorkerUrl(mapWorkerUrl);
ensurePmtilesProtocol();

function applyMapRotation(map: maplibregl.Map, allowRotate: boolean, animateReset: boolean) {
  if (allowRotate) {
    map.dragRotate.enable();
    map.touchZoomRotate.enableRotation();
    map.touchPitch.enable();
    map.keyboard.enableRotation();
  } else {
    map.dragRotate.disable();
    map.touchZoomRotate.disableRotation();
    map.touchPitch.disable();
    map.keyboard.disableRotation();
    if (map.getBearing() !== 0 || map.getPitch() !== 0) {
      map.resetNorthPitch(animateReset ? { duration: 300 } : { duration: 0 });
    }
  }
}

export function useMapInstance(theme: Theme, allowRotate: boolean) {
  const initialTheme = useRef(theme);
  const initialAllowRotate = useRef(allowRotate);
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const [mapInstance, setMapInstance] = useState<maplibregl.Map | null>(null);
  const [zoom, setZoom] = useState(10);
  const [mapError, setMapError] = useState("");
  useEffect(() => {
    if (!container.current) return;
    let instance: maplibregl.Map;
    let disposed = false;
    try {
      instance = new maplibregl.Map({
        container: container.current,
        center: [126.98, 37.56],
        maxBounds: [
          [123, 31],
          [133, 40],
        ],
        zoom: 10,
        minZoom: 6,
        attributionControl: {
          compact: true,
          customAttribution:
            '자료: <a href="https://www.localdata.go.kr/" target="_blank" rel="noreferrer">행정안전부 LOCALDATA</a> · 경계: <a href="https://sgis.kostat.go.kr/" target="_blank" rel="noreferrer">SGIS</a> / <a href="https://github.com/vuski/admdongkor" target="_blank" rel="noreferrer">vuski</a> (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>)',
        },
        style: "/styles/quiet-" + initialTheme.current + ".json",
      });
      map.current = instance;
      applyMapRotation(instance, initialAllowRotate.current, false);
      const collapseAttrib = () => {
        const attrib = container.current?.querySelector<HTMLElement>(".maplibregl-ctrl-attrib");
        if (attrib) {
          attrib.classList.remove("maplibregl-compact-show");
          if (attrib instanceof HTMLDetailsElement) attrib.open = false;
        }
      };
      collapseAttrib();
      instance.on("load", () => {
        if (!disposed) {
          collapseAttrib();
          setMapInstance(instance);
        }
      });
      instance.on("zoom", () => {
        if (!disposed) setZoom(instance.getZoom());
      });
      instance.on("error", (event) => {
        if (
          "sourceId" in event &&
          typeof event.sourceId === "string" &&
          (event.sourceId === ELEVATION_SOURCE ||
            event.sourceId === LAND_ZONES_SOURCE ||
            LAND_PRICE_SOURCES.has(event.sourceId) ||
            SGIS_SOURCES.has(event.sourceId))
        )
          return;
        if (!disposed) setMapError("지도 일부를 불러오지 못했습니다. 페이지를 새로고침해주세요.");
      });
    } catch {
      map.current?.remove();
      map.current = null;
      // 외부 WebGL 리소스 초기화 실패를 화면에 알립니다.
      // oxlint-disable-next-line react/set-state-in-effect
      setMapError("지도를 시작하지 못했습니다. 브라우저의 WebGL 지원을 확인해주세요.");
      return;
    }
    return () => {
      disposed = true;
      instance.remove();
      map.current = null;
    };
  }, []);

  // Show MapLibre attribution on hover (and keyboard focus) instead of requiring a click.
  useEffect(() => {
    if (!mapInstance) return;
    const attrib = container.current?.querySelector<HTMLElement>(".maplibregl-ctrl-attrib");
    if (!attrib) return;
    const show = () => {
      attrib.classList.add("maplibregl-compact-show");
      if (attrib instanceof HTMLDetailsElement) attrib.open = true;
    };
    const hide = () => {
      attrib.classList.remove("maplibregl-compact-show");
      if (attrib instanceof HTMLDetailsElement) attrib.open = false;
    };
    const onFocusOut = (e: FocusEvent) => {
      if (!attrib.contains(e.relatedTarget as Node | null)) hide();
    };
    attrib.addEventListener("mouseenter", show);
    attrib.addEventListener("mouseleave", hide);
    attrib.addEventListener("focusin", show);
    attrib.addEventListener("focusout", onFocusOut);
    return () => {
      attrib.removeEventListener("mouseenter", show);
      attrib.removeEventListener("mouseleave", hide);
      attrib.removeEventListener("focusin", show);
      attrib.removeEventListener("focusout", onFocusOut);
    };
  }, [mapInstance]);

  useEffect(() => {
    if (!mapInstance) return;
    applyMapRotation(mapInstance, allowRotate, true);
  }, [mapInstance, allowRotate]);

  return { container, mapInstance, mapError, setMapError, zoom };
}
