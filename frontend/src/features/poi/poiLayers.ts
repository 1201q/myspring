import type { ExpressionSpecification, Map as LibreMap } from "maplibre-gl";
import type { PoiKey } from "../../ui/layers";
import { CULTURE_POINTS_ID, hasCultureFacilityAt } from "../culture/cultureLayers.ts";
import { HOSPITAL_POINTS_ID, hasHospitalAt } from "../hospitals/hospitalLayers.ts";
import { TRADITIONAL_MARKET_POINTS_ID, hasTraditionalMarketAt } from "../markets/marketLayers.ts";
import { SCHOOL_POINTS_ID } from "../schools/schoolLayers.ts";

type Marker = { id: string; size: number; innerDot?: boolean; innerCross?: boolean };
export type PoiLayer = {
  source: string;
  points: string;
  labels: string;
  pointZoom: number;
  labelZoom: number;
  fallback: "schoolHex" | "hospitalHex" | "marketHex" | "cultureHex";
  markers: Marker[];
  icon?: ExpressionSpecification;
  text?: ExpressionSpecification;
  iconSize: (scale: number) => ExpressionSpecification;
  opacity: (dim: boolean) => number | ExpressionSpecification;
  aboveSymbols?: boolean;
  blockedBy: ((map: LibreMap, x: number, y: number) => boolean)[];
};

const school = "school-diamond";
const university = "university-diamond";
const general = "general-hospital-cross";
const tertiary = "tertiary-hospital-cross";

export const POI_LAYERS: Record<PoiKey, PoiLayer> = {
  schools: {
    source: "schools",
    points: SCHOOL_POINTS_ID,
    labels: "school-labels",
    pointZoom: 10,
    labelZoom: 14,
    fallback: "schoolHex",
    markers: [
      { id: school, size: 20 },
      { id: university, size: 24, innerDot: true },
    ],
    icon: ["match", ["get", "kind"], "university", university, school],
    iconSize: (scale) => ["interpolate", ["linear"], ["zoom"], 10, 0.32 * scale, 14, 0.64 * scale],
    opacity: (dim) => ["match", ["get", "kind"], "university", dim ? 0.72 : 1, dim ? 0.45 : 0.75],
    blockedBy: [hasCultureFacilityAt, hasHospitalAt, hasTraditionalMarketAt],
  },
  hospitals: {
    source: "general-hospitals",
    points: HOSPITAL_POINTS_ID,
    labels: "general-hospital-labels",
    pointZoom: 9,
    labelZoom: 12,
    fallback: "hospitalHex",
    markers: [
      { id: general, size: 22, innerCross: true },
      { id: tertiary, size: 26, innerCross: true },
    ],
    icon: ["match", ["get", "grade"], "상급종합", tertiary, general],
    iconSize: (scale) => [
      "interpolate",
      ["linear"],
      ["zoom"],
      9,
      ["match", ["get", "grade"], "상급종합", 0.54 * scale, 0.42 * scale],
      13,
      ["match", ["get", "grade"], "상급종합", 0.88 * scale, 0.72 * scale],
    ],
    text: [
      "step",
      ["zoom"],
      ["case", ["==", ["get", "grade"], "상급종합"], ["get", "name"], ""],
      13,
      ["get", "name"],
    ],
    opacity: (dim) => ["match", ["get", "grade"], "상급종합", dim ? 0.78 : 1, dim ? 0.5 : 0.88],
    blockedBy: [hasCultureFacilityAt],
  },
  markets: {
    source: "traditional-markets",
    points: TRADITIONAL_MARKET_POINTS_ID,
    labels: "traditional-market-labels",
    pointZoom: 9,
    labelZoom: 13,
    fallback: "marketHex",
    markers: [{ id: "traditional-market-badge", size: 21 }],
    iconSize: (scale) => ["interpolate", ["linear"], ["zoom"], 9, 0.44 * scale, 13, 0.74 * scale],
    opacity: (dim) => (dim ? 0.48 : 0.88),
    blockedBy: [hasCultureFacilityAt, hasHospitalAt],
  },
  culture: {
    source: "culture-facilities",
    points: CULTURE_POINTS_ID,
    labels: "culture-facility-labels",
    pointZoom: 8,
    labelZoom: 14,
    fallback: "cultureHex",
    markers: [{ id: "culture-facility-marker", size: 18 }],
    iconSize: (scale) => ["interpolate", ["linear"], ["zoom"], 8, 0.45 * scale, 14, 0.77 * scale],
    opacity: (dim) => (dim ? 0.45 : 0.75),
    aboveSymbols: true,
    blockedBy: [],
  },
};

export function mountPoiLayer(map: LibreMap, layer: PoiLayer) {
  const { source, points, labels } = layer;
  map.addSource(source, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  const before = layer.aboveSymbols
    ? undefined
    : map.getStyle().layers.find((item) => item.type === "symbol")?.id;
  map.addLayer(
    {
      id: points,
      type: "symbol",
      source,
      minzoom: layer.pointZoom,
      layout: {
        visibility: "none",
        "icon-image": layer.icon ?? layer.markers[0].id,
        "icon-size": layer.iconSize(1),
        "icon-allow-overlap": true,
        "icon-ignore-placement": true,
      },
    },
    before,
  );
  map.addLayer({
    id: labels,
    type: "symbol",
    source,
    minzoom: layer.labelZoom,
    layout: {
      visibility: "none",
      "text-field": layer.text ?? ["get", "name"],
      "text-font": ["Noto Sans Regular"],
      "text-size": 11,
      "text-max-width": 8,
      "text-padding": 4,
      "text-anchor": "top",
    },
    paint: { "text-halo-width": 1.5 },
  });
  return () => {
    for (const id of [labels, points]) if (map.getLayer(id)) map.removeLayer(id);
    if (map.getSource(source)) map.removeSource(source);
    for (const { id } of layer.markers) if (map.hasImage(id)) map.removeImage(id);
  };
}
