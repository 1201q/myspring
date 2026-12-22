import { useRef, useEffect } from "react";
import { MapboxOverlay } from "@deck.gl/mapbox";
import type { Map as LibreMap } from "maplibre-gl";
import { areaFillAnchor } from "../areaLayers";

export const AREA_HIGHLIGHTS = "playback-area-highlights";
export const DONG_BACKGROUND = "playback-dong-background";
export const DONG_BORDER = "playback-dong-border";
function installGridOverlay(map: LibreMap) {
  // deck.gl 9.4 reads transform.height when MapLibre supplies clip planes.
  // MapLibre 6 no longer exposes transform, so derive height from the map canvas.
  const deckMap = map as LibreMap & { transform?: { readonly height: number } };
  const addedTransform = deckMap.transform === undefined;
  if (addedTransform) {
    deckMap.transform = {
      get height() {
        return map.getCanvas().clientHeight;
      },
    };
  }
  const control = new MapboxOverlay({ interleaved: true, layers: [] });
  map.addControl(control);
  return {
    control,
    remove: () => {
      map.removeControl(control);
      if (addedTransform) delete deckMap.transform;
    },
  };
}

export function usePlaybackOverlays(map: LibreMap | null) {
  const overlay = useRef<MapboxOverlay | null>(null);
  const gridOverlay = useRef<MapboxOverlay | null>(null);
  useEffect(() => {
    if (!map) return;
    let viewportWidth = 0;
    let viewportHeight = 0;
    const control = new MapboxOverlay({
      interleaved: false,
      pickingRadius: 3,
      layers: [],
      onResize: ({ width, height }) => {
        viewportWidth = width;
        viewportHeight = height;
      },
      onAfterRender: ({ gl }) => {
        const canvas = gl.canvas;
        if (!(canvas instanceof HTMLCanvasElement)) return;
        const container = map.getContainer();
        // Hide frames rendered with Deck's initial viewport before it matches the map's layout.
        // Compare CSS sizes only: the two canvases manage their backing buffers independently.
        const ready =
          viewportWidth > 0 &&
          viewportHeight > 0 &&
          Math.abs(viewportWidth - container.clientWidth) <= 1 &&
          Math.abs(viewportHeight - container.clientHeight) <= 1;
        canvas.style.visibility = ready ? "visible" : "hidden";
      },
    });
    map.addControl(control);
    overlay.current = control;
    return () => {
      map.removeControl(control);
      overlay.current = null;
    };
  }, [map]);
  useEffect(() => {
    if (!map) return;
    const before = areaFillAnchor(map.getStyle().layers);
    for (const id of [AREA_HIGHLIGHTS, DONG_BACKGROUND]) {
      map.addSource(id, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer(
        { id, source: id, type: "fill", paint: { "fill-color": ["to-color", ["get", "color"]] } },
        before,
      );
    }
    map.addLayer(
      { id: DONG_BORDER, source: DONG_BACKGROUND, type: "line", paint: { "line-width": 0.7 } },
      before,
    );
    const grid = installGridOverlay(map);
    gridOverlay.current = grid.control;
    return () => {
      gridOverlay.current = null;
      grid.remove();
      for (const id of [DONG_BORDER, DONG_BACKGROUND, AREA_HIGHLIGHTS]) {
        if (map.getLayer(id)) map.removeLayer(id);
      }
      for (const id of [DONG_BACKGROUND, AREA_HIGHLIGHTS]) {
        if (map.getSource(id)) map.removeSource(id);
      }
    };
  }, [map]);

  return { overlay, gridOverlay };
}
