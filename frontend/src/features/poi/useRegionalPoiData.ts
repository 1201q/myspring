import { useCallback, useEffect, useMemo, useState } from "react";
import type { Feature, FeatureCollection, MultiPolygon, Point, Polygon } from "geojson";
import { fetchJson } from "../../lib/fetchJson.ts";
import { createPolygonLocator } from "../../lib/geo.ts";

export type PoiFeatureCollection<P> = FeatureCollection<Point, P> & {
  referenceDate: string;
};

type Options = {
  url: string;
  enabled?: boolean;
  boundary?: Polygon | MultiPolygon;
  loadError: string;
  formatError: string;
};

/**
 * Loads a nationwide static POI GeoJSON snapshot once when enabled and filters
 * its point features to the currently selected region/area polygon.
 */
export function useRegionalPoiData<P, T extends PoiFeatureCollection<P> = PoiFeatureCollection<P>>({
  url,
  enabled = true,
  boundary,
  loadError,
  formatError,
}: Options) {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);

  const locate = useMemo(
    () => (enabled && boundary ? createPolygonLocator([boundary]) : null),
    [boundary, enabled],
  );

  const regionalFeatures = useMemo<Feature<Point, P>[] | null>(() => {
    if (!data || !locate) return null;
    return data.features.filter(
      ({
        geometry: {
          coordinates: [lng, lat],
        },
      }) => locate(lng, lat) >= 0,
    );
  }, [data, locate]);

  useEffect(() => {
    if (!enabled || data || failed) return;
    const controller = new AbortController();
    fetchJson<T>(url, {
      signal: controller.signal,
      timeout: 30000,
      error: loadError,
    })
      .then((snapshot) => {
        if (controller.signal.aborted) return;
        if (
          snapshot.type !== "FeatureCollection" ||
          !Array.isArray(snapshot.features) ||
          !snapshot.features.length ||
          !snapshot.referenceDate
        ) {
          throw new Error(formatError);
        }
        setData(snapshot);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [enabled, data, failed, url, loadError, formatError]);

  const retry = useCallback(() => setFailed(false), []);

  return { data, failed, retry, locate, regionalFeatures };
}
