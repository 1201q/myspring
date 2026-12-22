import { useCallback, useEffect, useRef, useState } from "react";
import type * as maplibregl from "maplibre-gl";
import { MAP_PALETTE, type Theme } from "../lib/theme";

export function useGeolocation(mapInstance: maplibregl.Map | null, theme: Theme) {
  const [locating, setLocating] = useState(false);
  const [gpsError, setGpsError] = useState("");
  const [gpsTarget, setGpsTarget] = useState<{ lng: number; lat: number; seq: number } | null>(
    null,
  );

  const request = useRef(0);
  useEffect(
    () => () => {
      request.current++;
    },
    [mapInstance],
  );

  const locateMe = useCallback(() => {
    if (!mapInstance) return;
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setGpsError("이 브라우저에서는 위치 기능을 지원하지 않습니다.");
      return;
    }
    setGpsError("");
    setLocating(true);
    const id = ++request.current;
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (id !== request.current) return;
        const { longitude: lng, latitude: lat } = coords;
        setLocating(false);
        setGpsTarget({ lng, lat, seq: Date.now() });
        const pointData = {
          type: "FeatureCollection" as const,
          features: [
            {
              type: "Feature" as const,
              properties: {},
              geometry: { type: "Point" as const, coordinates: [lng, lat] },
            },
          ],
        };
        const existing = mapInstance.getSource("user-location") as
          maplibregl.GeoJSONSource | undefined;
        if (existing) {
          existing.setData(pointData);
        } else {
          const palette = MAP_PALETTE[theme];
          mapInstance.addSource("user-location", { type: "geojson", data: pointData });
          mapInstance.addLayer({
            id: "user-location-halo",
            type: "circle",
            source: "user-location",
            paint: {
              "circle-radius": 16,
              "circle-color": palette.accentHex,
              "circle-opacity": 0.22,
            },
          });
          mapInstance.addLayer({
            id: "user-location-dot",
            type: "circle",
            source: "user-location",
            paint: {
              "circle-radius": 6,
              "circle-color": palette.accentHex,
              "circle-stroke-width": 2,
              "circle-stroke-color": "#ffffff",
            },
          });
        }
        mapInstance.flyTo({
          center: [lng, lat],
          zoom: Math.max(mapInstance.getZoom(), 14),
          duration: 700,
        });
      },
      (err) => {
        if (id !== request.current) return;
        setLocating(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGpsError("위치 권한이 거부되었습니다. 브라우저 설정에서 허용해 주세요.");
        } else if (err.code === err.TIMEOUT) {
          setGpsError("현재 위치를 가져오는 데 시간이 초과되었습니다.");
        } else {
          setGpsError("현재 위치를 확인할 수 없습니다.");
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  }, [mapInstance, theme]);

  return { locating, locateMe, gpsTarget, gpsError, dismissGpsError: () => setGpsError("") };
}
