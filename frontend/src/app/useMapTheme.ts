import { useState, useEffect } from "react";
import type * as maplibregl from "maplibre-gl";
import { mutedBasemapPaint, type Theme } from "../lib/theme";

export function useTheme() {
  // 다크 우선: 저장된 값이 "light"일 때만 라이트 모드로 시작합니다.
  const [theme, setTheme] = useState<Theme>(() => {
    try {
      return localStorage.getItem("permit-map-theme") === "light" ? "light" : "dark";
    } catch {
      return "dark";
    }
  });

  const toggleTheme = () => setTheme((current) => (current === "light" ? "dark" : "light"));
  return { theme, toggleTheme };
}

export function useMapTheme(
  mapInstance: maplibregl.Map | null,
  theme: Theme,
  showElevation: boolean,
  setMapError: (message: string) => void,
) {
  useEffect(() => {
    try {
      localStorage.setItem("permit-map-theme", theme);
    } catch {
      /* 저장소가 꺼져 있을 수 있습니다. */
    }
    document.documentElement.dataset.theme = theme;
    if (!mapInstance) return;
    const controller = new AbortController();
    async function applyTheme() {
      try {
        const response = await fetch("/styles/quiet-" + theme + ".json", {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Theme unavailable");
        const style: maplibregl.StyleSpecification = await response.json();
        if (controller.signal.aborted) return;
        for (const layer of style.layers) {
          if (!mapInstance!.getLayer(layer.id)) continue;
          const paint: Record<string, Parameters<maplibregl.Map["setPaintProperty"]>[2]> = {
            ...layer.paint,
          };
          for (const [property, value] of Object.entries(mutedBasemapPaint(layer, theme) ?? {})) {
            paint[property] = showElevation ? value : paint[property];
          }
          for (const [property, value] of Object.entries(paint))
            mapInstance!.setPaintProperty(
              layer.id,
              property as Parameters<maplibregl.Map["setPaintProperty"]>[1],
              value,
            );
        }
      } catch {
        if (!controller.signal.aborted)
          setMapError("지도 테마를 불러오지 못했습니다. 다시 전환해 주세요.");
      }
    }
    void applyTheme();
    return () => controller.abort();
  }, [theme, showElevation, mapInstance, setMapError]);
}
