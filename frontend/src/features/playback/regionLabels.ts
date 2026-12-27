// 지역 선택 모드의 이름 라벨: 지금 클릭할 수 있는 시도·시군구·행정동 이름을 지도에 표시합니다.
import type { Feature, FeatureCollection, MultiPolygon, Point, Polygon } from "geojson";
import type { ExpressionSpecification, LayerSpecification } from "maplibre-gl";
import type { RegionBoundaries } from "../../data/regionBoundaries";
import type { SigunguBoundaries } from "../../data/sigungu";
import type { DongBoundaries } from "../dong/dongStatistics";
import type { MapPalette } from "../../lib/theme";
import { labelPoint, type LabelPoint } from "../../lib/labelPoint.ts";

export const REGION_LABELS = "playback-region-labels";

type LabelLevel = "region" | "area" | "dong";
export type RegionLabelProperties = {
  code: string;
  name: string;
  level: LabelLevel;
  /** 행정동을 고르는 중이라 뒤로 물러난 주변 시군구. */
  faded: boolean;
  /** 작을수록 먼저 배치됩니다: 행정동 → 시군구 → 인접 시도, 같은 단계에서는 넓은 지역부터. */
  order: number;
};
export type RegionLabels = FeatureCollection<Point, RegionLabelProperties>;

// 경계 객체는 지역별로 재사용되므로 라벨 지점은 한 번만 계산합니다.
const points = new WeakMap<Polygon | MultiPolygon, LabelPoint>();
function pointOf(geometry: Polygon | MultiPolygon) {
  let point = points.get(geometry);
  if (!point) points.set(geometry, (point = labelPoint(geometry)));
  return point;
}

const LEVEL_ORDER: Record<LabelLevel, number> = { dong: 0, area: 100, region: 200 };

export function regionLabels({
  regions,
  areas,
  dongs,
  selectedArea,
}: {
  regions: RegionBoundaries | null;
  areas: SigunguBoundaries | null;
  dongs: DongBoundaries | null;
  selectedArea: string | null;
}): RegionLabels {
  const hasDongs = !!dongs?.features.length;
  const label = (
    geometry: Polygon | MultiPolygon,
    code: string,
    name: string,
    level: LabelLevel,
  ): Feature<Point, RegionLabelProperties> => {
    const { position, area } = pointOf(geometry);
    return {
      type: "Feature",
      properties: {
        code,
        name,
        level,
        faded: hasDongs && level === "area",
        order: LEVEL_ORDER[level] - area,
      },
      geometry: { type: "Point", coordinates: position },
    };
  };
  return {
    type: "FeatureCollection",
    features: [
      ...(regions?.features ?? []).map((f) =>
        label(f.geometry, f.properties.id, f.properties.name, "region"),
      ),
      // 행정동 이름이 펼쳐진 시군구는 자기 이름을 겹쳐 쓰지 않습니다.
      ...(areas?.features ?? [])
        .filter((f) => !hasDongs || f.properties.code !== selectedArea)
        .map((f) => label(f.geometry, f.properties.code, f.properties.name, "area")),
      ...(dongs?.features ?? []).map((f) =>
        label(f.geometry, f.properties.code, f.properties.name, "dong"),
      ),
    ],
  };
}

export const REGION_LABEL_LAYER: LayerSpecification = {
  id: REGION_LABELS,
  source: REGION_LABELS,
  type: "symbol",
  layout: {
    "text-field": ["get", "name"],
    "text-font": ["Noto Sans Bold"],
    "text-size": [
      "step",
      ["zoom"],
      ["match", ["get", "level"], "region", 14, 11],
      10,
      ["match", ["get", "level"], "region", 16, "area", 14, 12],
    ],
    "text-max-width": 8,
    "text-padding": 2,
    "symbol-sort-key": ["get", "order"],
  },
  paint: {
    "text-halo-width": 2,
    "text-opacity": ["case", ["get", "faded"], 0.6, 1],
  },
};

/** 호버·미리보기·선택한 지역은 강조색으로 칠합니다. */
export function regionLabelColor(
  active: (string | null | undefined)[],
  palette: MapPalette,
): ExpressionSpecification {
  const codes = active.filter((code): code is string => !!code);
  return [
    "case",
    ["in", ["get", "code"], ["literal", codes]],
    palette.accentInkHex,
    palette.inkHex,
  ];
}
