import type { FeatureCollection, LineString, Point } from "geojson";
import { fetchJson } from "../../lib/fetchJson.ts";

export type Line = { id: string; name: string; color: string; region: string };
type Manifest = { osmBaseTimestamp: string; lines: Line[] };
export type Dataset = {
  manifest: Manifest;
  routes: FeatureCollection<LineString>;
  stations: FeatureCollection<Point>;
};

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}
function validManifest(m: unknown): m is Manifest {
  return (
    record(m) &&
    typeof m.osmBaseTimestamp === "string" &&
    Array.isArray(m.lines) &&
    m.lines.length > 0 &&
    m.lines.every(
      (line: unknown) =>
        record(line) && ["id", "name", "region", "color"].every((k) => typeof line[k] === "string"),
    )
  );
}
function position(p: unknown) {
  return Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);
}
function validFeatures<T extends Point | LineString>(
  data: unknown,
  type: T["type"],
): data is FeatureCollection<T> {
  return (
    record(data) &&
    data.type === "FeatureCollection" &&
    Array.isArray(data.features) &&
    data.features.every((f: unknown) => {
      if (
        !record(f) ||
        f.type !== "Feature" ||
        !record(f.geometry) ||
        f.geometry.type !== type ||
        !record(f.properties) ||
        typeof f.properties.routeId !== "string" ||
        typeof f.properties.color !== "string"
      )
        return false;
      const coords = f.geometry.coordinates;
      return type === "Point"
        ? typeof f.properties.name === "string" && position(coords)
        : Number.isFinite(f.properties.offset) &&
            Array.isArray(coords) &&
            coords.length >= 2 &&
            coords.every(position);
    })
  );
}

export async function loadDataset(signal: AbortSignal): Promise<Dataset> {
  const load = (path: string) =>
    fetchJson<unknown>("/data/subway/" + path, {
      signal,
      timeout: 30000,
      error: "지하철 노선을 불러오지 못했습니다.",
    });
  async function part(manifestPath: string, prefix: string): Promise<Dataset> {
    const [manifest, routes, stations] = await Promise.all([
      load(manifestPath),
      load(prefix + "-routes.geojson"),
      load(prefix + "-stations.geojson"),
    ]);
    if (
      !validManifest(manifest) ||
      !validFeatures<LineString>(routes, "LineString") ||
      !validFeatures<Point>(stations, "Point")
    )
      throw new Error("지하철 데이터 형식이 올바르지 않습니다.");
    return { manifest, routes, stations };
  }
  const [metro, regional] = await Promise.all([
    part("manifest.json", "seoul-metropolitan"),
    part("regional-manifest.json", "regional"),
  ]);
  return {
    manifest: {
      osmBaseTimestamp: [
        metro.manifest.osmBaseTimestamp,
        regional.manifest.osmBaseTimestamp,
      ].sort()[0],
      lines: [...metro.manifest.lines, ...regional.manifest.lines],
    },
    routes: {
      type: "FeatureCollection",
      features: [...metro.routes.features, ...regional.routes.features],
    },
    stations: {
      type: "FeatureCollection",
      features: [...metro.stations.features, ...regional.stations.features],
    },
  };
}
